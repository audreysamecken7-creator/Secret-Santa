-- =====================================================================
-- Secret Santa 2026 : schéma PostgreSQL (idempotent, rejouable sans risque)
-- =====================================================================
-- Principe : la table `assignments` ne contient AUCUNE donnée lisible.
-- Le destinataire de chaque participant est chiffré (AES-256-GCM) avec une
-- clé dérivée (scrypt) d'un code de révélation qui n'est jamais stocké et
-- n'existe que dans l'e-mail reçu par le participant.
-- =====================================================================

CREATE TABLE IF NOT EXISTS settings (
  id                 SMALLINT PRIMARY KEY CHECK (id = 1),
  reveal_at          TIMESTAMPTZ NOT NULL,
  registration_open  BOOLEAN NOT NULL DEFAULT TRUE,
  registration_code  VARCHAR(64),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS participants (
  id                       INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  first_name               VARCHAR(60)  NOT NULL CHECK (length(btrim(first_name)) > 0),
  last_name                VARCHAR(60)  NOT NULL CHECK (length(btrim(last_name)) > 0),
  email                    VARCHAR(254) NOT NULL,
  email_normalized         VARCHAR(254) NOT NULL UNIQUE,
  email_verified_at        TIMESTAMPTZ,
  mx_status                VARCHAR(10)  NOT NULL DEFAULT 'unknown'
                             CHECK (mx_status IN ('unknown', 'ok', 'invalid')),
  verification_token_hash  CHAR(64),
  verification_expires_at  TIMESTAMPTZ,
  verification_sent_at     TIMESTAMPTZ,
  source                   VARCHAR(10)  NOT NULL CHECK (source IN ('admin', 'self')),
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Deux participants ne peuvent pas porter exactement le même nom :
-- sinon l'e-mail « tu offres à Marie Martin » serait ambigu.
CREATE UNIQUE INDEX IF NOT EXISTS participants_full_name_uq
  ON participants (lower(first_name), lower(last_name));
CREATE UNIQUE INDEX IF NOT EXISTS participants_verification_token_uq
  ON participants (verification_token_hash) WHERE verification_token_hash IS NOT NULL;

-- Une seule ligne : l'état du tirage.
CREATE TABLE IF NOT EXISTS draw_state (
  id                 SMALLINT PRIMARY KEY CHECK (id = 1),
  drawn_at           TIMESTAMPTZ,
  participant_count  INTEGER
);
INSERT INTO draw_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Attributions chiffrées. Aucune colonne « receiver_id » : le destinataire
-- n'existe que dans `ciphertext`, déchiffrable uniquement avec le code du donneur.
CREATE TABLE IF NOT EXISTS assignments (
  giver_id         INTEGER PRIMARY KEY REFERENCES participants(id) ON DELETE RESTRICT,
  kdf_salt         BYTEA NOT NULL,
  iv               BYTEA NOT NULL,
  ciphertext       BYTEA NOT NULL,
  auth_tag         BYTEA NOT NULL,
  failed_attempts  INTEGER NOT NULL DEFAULT 0,
  locked_until     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- File d'envoi : la charge chiffrée (code + destinataire) n'existe que
-- tant que l'e-mail n'a pas été remis. Elle est effacée au succès.
CREATE TABLE IF NOT EXISTS mail_outbox (
  participant_id   INTEGER PRIMARY KEY REFERENCES participants(id) ON DELETE RESTRICT,
  status           VARCHAR(10) NOT NULL CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  sealed_payload   BYTEA,
  attempts         INTEGER NOT NULL DEFAULT 0,
  last_error       VARCHAR(200),
  last_attempt_at  TIMESTAMPTZ,
  sent_at          TIMESTAMPTZ,
  CONSTRAINT mail_outbox_sent_is_wiped CHECK (status <> 'sent' OR sealed_payload IS NULL)
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash   CHAR(64) PRIMARY KEY,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL
);

-- ---------------------------------------------------------------------
-- Garde-fous au niveau base : le tirage est définitif.
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION ss_draw_done() RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM draw_state WHERE id = 1 AND drawn_at IS NOT NULL)
$$;

CREATE OR REPLACE FUNCTION ss_guard_participants() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF ss_draw_done() THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'SS_LOCKED: impossible d''ajouter un participant après le tirage';
    ELSIF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'SS_LOCKED: impossible de supprimer un participant après le tirage';
    ELSIF NEW.first_name IS DISTINCT FROM OLD.first_name
       OR NEW.last_name IS DISTINCT FROM OLD.last_name
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.email_normalized IS DISTINCT FROM OLD.email_normalized THEN
      RAISE EXCEPTION 'SS_LOCKED: impossible de modifier un participant après le tirage';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS ss_participants_guard ON participants;
CREATE TRIGGER ss_participants_guard
  BEFORE INSERT OR UPDATE OR DELETE ON participants
  FOR EACH ROW EXECUTE FUNCTION ss_guard_participants();

CREATE OR REPLACE FUNCTION ss_guard_assignments() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF ss_draw_done() THEN
      RAISE EXCEPTION 'SS_LOCKED: le tirage est déjà effectué';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'SS_LOCKED: les attributions sont définitives';
  ELSIF NEW.giver_id IS DISTINCT FROM OLD.giver_id
     OR NEW.kdf_salt IS DISTINCT FROM OLD.kdf_salt
     OR NEW.iv IS DISTINCT FROM OLD.iv
     OR NEW.ciphertext IS DISTINCT FROM OLD.ciphertext
     OR NEW.auth_tag IS DISTINCT FROM OLD.auth_tag THEN
    RAISE EXCEPTION 'SS_LOCKED: les attributions sont définitives';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS ss_assignments_guard ON assignments;
CREATE TRIGGER ss_assignments_guard
  BEFORE INSERT OR UPDATE OR DELETE ON assignments
  FOR EACH ROW EXECUTE FUNCTION ss_guard_assignments();

CREATE OR REPLACE FUNCTION ss_guard_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'SS_LOCKED: TRUNCATE interdit sur %', TG_TABLE_NAME;
END $$;

DROP TRIGGER IF EXISTS ss_assignments_no_truncate ON assignments;
CREATE TRIGGER ss_assignments_no_truncate
  BEFORE TRUNCATE ON assignments
  FOR EACH STATEMENT EXECUTE FUNCTION ss_guard_truncate();

CREATE OR REPLACE FUNCTION ss_guard_outbox() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF ss_draw_done() THEN
      RAISE EXCEPTION 'SS_LOCKED: le tirage est déjà effectué';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'SS_LOCKED: la file d''envoi ne peut pas être supprimée';
  ELSIF OLD.sealed_payload IS NULL AND NEW.sealed_payload IS NOT NULL THEN
    RAISE EXCEPTION 'SS_LOCKED: une charge effacée ne peut pas être recréée';
  ELSIF OLD.sealed_payload IS NOT NULL AND NEW.sealed_payload IS NOT NULL
        AND NEW.sealed_payload IS DISTINCT FROM OLD.sealed_payload THEN
    RAISE EXCEPTION 'SS_LOCKED: la charge chiffrée ne peut pas être modifiée';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS ss_outbox_guard ON mail_outbox;
CREATE TRIGGER ss_outbox_guard
  BEFORE INSERT OR UPDATE OR DELETE ON mail_outbox
  FOR EACH ROW EXECUTE FUNCTION ss_guard_outbox();

CREATE OR REPLACE FUNCTION ss_guard_draw_state() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'SS_LOCKED: l''état du tirage ne peut pas être supprimé';
  END IF;
  IF OLD.drawn_at IS NOT NULL THEN
    RAISE EXCEPTION 'SS_LOCKED: le tirage est définitif';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS ss_draw_state_guard ON draw_state;
CREATE TRIGGER ss_draw_state_guard
  BEFORE UPDATE OR DELETE ON draw_state
  FOR EACH ROW EXECUTE FUNCTION ss_guard_draw_state();
