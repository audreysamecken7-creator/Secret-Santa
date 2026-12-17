import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import PublicLayout from './components/PublicLayout.jsx';
import Home from './pages/Home.jsx';
import Register from './pages/Register.jsx';
import Confirm from './pages/Confirm.jsx';
import Reveal from './pages/Reveal.jsx';
import AdminApp from './pages/admin/AdminApp.jsx';
import NotFound from './pages/NotFound.jsx';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => window.scrollTo(0, 0), [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="participer" element={<Register />} />
          <Route path="confirmer" element={<Confirm />} />
          <Route path="revelation" element={<Reveal />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="admin/*" element={<AdminApp />} />
      </Routes>
    </>
  );
}
