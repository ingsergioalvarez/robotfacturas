import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Facturas from './pages/Facturas.jsx';
import Proveedores from './pages/Proveedores.jsx';
import VoBo from './pages/VoBo.jsx';
import Reconciliacion from './pages/Reconciliacion.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/"               element={<Dashboard />} />
          <Route path="/facturas"       element={<Facturas />} />
          <Route path="/proveedores"    element={<Proveedores />} />
          <Route path="/vobo"           element={<VoBo />} />
          <Route path="/reconciliacion" element={<Reconciliacion />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}
