import React from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Box } from "@chakra-ui/react";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import Settings from "./pages/Settings";
import BulkUpload from "./pages/BulkUpload";
import CategoryManager from "./pages/CategoryManager";
import SegmentManager from "./pages/SegmentManager";
import ContentManager from "./pages/ContentManager";
import ContentUpload from "./pages/ContentUpload";
import Login from "./pages/Login";
import AdsManager from "./pages/AdsManager";
import AdStats from "./pages/AdStats";
import Notifications from "./pages/Notifications";
import { isLoggedIn } from "./api/client";
import { SegmentsProvider } from "./context/SegmentsContext.jsx";

// Removed 2026-10-12 (feature/admin-ui): /categories (a mock that kept its list
// in the browser only — the real page is /manage-categories) and /article/:id
// (read a server address that never existed). Both old addresses now fall
// through to the Dashboard.
const App = () => {
  const location = useLocation();

  if (!isLoggedIn()) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (location.pathname === "/login") {
    return <Navigate to="/" replace />;
  }

  return (
    <SegmentsProvider>
      <Sidebar />
      <Box as="main" ml="248px" minH="100vh" px={{ base: 6, xl: 10 }} py={8}>
        <Box maxW="1320px">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/manage/:segment" element={<ContentManager />} />
            <Route path="/upload/:segment" element={<ContentUpload />} />
            <Route path="/bulk" element={<BulkUpload />} />
            <Route path="/manage-categories" element={<CategoryManager />} />
            <Route path="/segment-manager" element={<SegmentManager />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/ads" element={<AdsManager />} />
            <Route path="/ads/stats" element={<AdStats />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Box>
      </Box>
    </SegmentsProvider>
  );
};

export default App;
