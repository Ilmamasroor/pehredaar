import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import OfflineBanner from "./components/OfflineBanner.jsx";
import StoveStatusProvider from "./components/StoveStatusProvider.jsx";
import Home from "./screens/Home.jsx";
import ModePicker from "./screens/ModePicker.jsx";
import Setup from "./screens/Setup.jsx";
import LiveSession from "./screens/LiveSession.jsx";
import Alert from "./screens/Alert.jsx";
import Summary from "./screens/Summary.jsx";
import Calibrate from "./screens/Calibrate.jsx";
import History from "./screens/History.jsx";

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

export default function App() {
  return (
    <StoveStatusProvider>
      <ScrollToTop />
      <div className="app">
        <div className="app__banner">
          <OfflineBanner />
        </div>
        <main className="app__main">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/mode" element={<ModePicker />} />
            <Route path="/setup/:mode" element={<Setup />} />
            <Route path="/session/:id/watch" element={<LiveSession />} />
            <Route path="/session/:id/alert/:alertId" element={<Alert />} />
            <Route path="/session/:id/summary" element={<Summary />} />
            <Route path="/calibrate" element={<Calibrate />} />
            <Route path="/history" element={<History />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </StoveStatusProvider>
  );
}
