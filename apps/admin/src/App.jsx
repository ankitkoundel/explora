import React from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import Settings from "./pages/Settings";
import ReorderContent from "./pages/ReorderContent";
import BulkUpload from "./pages/BulkUpload";
import Categories from "./pages/Categories";
import Top10Upload from "./pages/uploads/Top10Upload";
import MovieMinuteUpload from "./pages/uploads/MovieMinuteUpload";
import ReadBitesUpload from "./pages/uploads/ReadBitesUpload";
import BelieveUpload from "./pages/uploads/BelieveUpload";
import TellUpload from "./pages/uploads/TellUpload";
import NewsUpload from "./pages/uploads/NewsUpload";
import CategoryManager from "./pages/CategoryManager";
import SegmentManager from "./pages/SegmentManager";
import NewsManager from "./pages/NewsManager";
import ReadBitesManager from "./pages/ReadBitesManager";
import MovieMinuteManager from "./pages/MovieMinuteManager";
import BelieveManager from "./pages/BelieveManager";
import TellMeWhyManager from "./pages/TellMeWhyManager";
import Top10Manager from "./pages/Top10Manager";


import Login from "./pages/Login";
import { isLoggedIn } from "./api/client";

// ✅ Import the SegmentsProvider context
import { SegmentsProvider } from "./context/SegmentsContext";

const App = () => {
  const location = useLocation(); // re-renders the gate on every navigation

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
        <div
          style={{
            marginLeft: "240px",
            padding: "20px",
            width: "100%",
          }}
        >
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/reorder" element={<ReorderContent />} />
            <Route path="/bulk" element={<BulkUpload />} />
            <Route path="/categories" element={<Categories />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/top10-upload" element={<Top10Upload />} />
            <Route path="/movie-minute-upload" element={<MovieMinuteUpload />} />
            <Route path="/read-bites-upload" element={<ReadBitesUpload />} />
            <Route path="/believe-upload" element={<BelieveUpload />} />
            <Route path="/tell-upload" element={<TellUpload />} />
            <Route path="/news-upload" element={<NewsUpload />} />
            <Route path="/manage-categories" element={<CategoryManager />} />
            <Route path="/segment-manager" element={<SegmentManager />} />
            <Route path="/manage-news" element={<NewsManager />} />
            <Route path="/read-bites/manage" element={<ReadBitesManager />} />
            <Route path="/movie-minute/manage" element={<MovieMinuteManager />} />
            <Route path="/believe/manage" element={<BelieveManager />} />
            <Route path="/tell-me-why/manage" element={<TellMeWhyManager />} />
            <Route path="/top10/manage" element={<Top10Manager />} />
          </Routes>
        </div>
      </div>
    </SegmentsProvider>
  );
};

export default App;