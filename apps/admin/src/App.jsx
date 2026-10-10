import React from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import Settings from "./pages/Settings";
import BulkUpload from "./pages/BulkUpload";
import Categories from "./pages/Categories";
import CategoryManager from "./pages/CategoryManager";
import SegmentManager from "./pages/SegmentManager";
import ContentManager from "./pages/ContentManager";
import ContentUpload from "./pages/ContentUpload";
import FullArticle from "./pages/FullArticle";
import Login from "./pages/Login";
import AdsManager from "./pages/AdsManager";
import AdStats from "./pages/AdStats";
import Notifications from "./pages/Notifications";
import { isLoggedIn } from "./api/client";
import { SegmentsProvider } from "./context/SegmentsContext.jsx";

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
      <div style={{ display: "flex" }}>
        <Sidebar />
        <div style={{ marginLeft: "240px", padding: "20px", width: "100%" }}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/manage/:segment" element={<ContentManager />} />
            <Route path="/upload/:segment" element={<ContentUpload />} />
            <Route path="/bulk" element={<BulkUpload />} />
            <Route path="/categories" element={<Categories />} />
            <Route path="/manage-categories" element={<CategoryManager />} />
            <Route path="/segment-manager" element={<SegmentManager />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/ads" element={<AdsManager />} />
            <Route path="/ads/stats" element={<AdStats />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/article/:id" element={<FullArticle />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </SegmentsProvider>
  );
};

export default App;
