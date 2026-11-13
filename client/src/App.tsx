import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import CheckIn from "./pages/CheckIn";
import Checklist from "./pages/Checklist";
import NotFound from "./pages/NotFound";
import Contributions from "./pages/Contributions";
import Dashboard from "./pages/Dashboard";
import EventDetail from "./pages/EventDetail";
import Guests from "./pages/Guests";
import Invitations from "./pages/Invitations";
import Join from "./pages/Join";
import Live from "./pages/Live";
import Login from "./pages/Login";
import NewEvent from "./pages/NewEvent";
import Payments from "./pages/Payments";
import Radar from "./pages/Radar";
import Register from "./pages/Register";
import Rsvp from "./pages/Rsvp";
import Seating from "./pages/Seating";
import Team from "./pages/Team";
import Themes from "./pages/Themes";
import Timeline from "./pages/Timeline";
import Vendors from "./pages/Vendors";
import Analytics from "./pages/Analytics";
import Report from "./pages/Report";
import Versions from "./pages/Versions";
import Scenarios from "./pages/Scenarios";
import Venue from "./pages/Venue";
import Voice from "./pages/Voice";

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="p-6 text-muted-foreground">Loading…</p>;
  // Login ke baad user ko usi page pe wapis bhejne ke liye path yaad rakhte hain
  return user ? <>{children}</> : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-6 text-muted-foreground">Loading…</p>;
  return user ? <Navigate to="/" replace /> : <>{children}</>;
}

const guarded = (el: ReactNode) => <Protected>{el}</Protected>;

export default function App() {
  return (
    <Routes>
      <Route path="/" element={guarded(<Dashboard />)} />
      <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
      <Route path="/events/new" element={guarded(<NewEvent />)} />
      <Route path="/events/:eventId" element={guarded(<EventDetail />)} />
      <Route path="/events/:eventId/guests" element={guarded(<Guests />)} />
      <Route path="/events/:eventId/seating" element={guarded(<Seating />)} />
      <Route path="/events/:eventId/timeline" element={guarded(<Timeline />)} />
      <Route path="/events/:eventId/vendors" element={guarded(<Vendors />)} />
      <Route path="/events/:eventId/payments" element={guarded(<Payments />)} />
      <Route path="/events/:eventId/contributions" element={guarded(<Contributions />)} />
      <Route path="/events/:eventId/radar" element={guarded(<Radar />)} />
      <Route path="/events/:eventId/invitations" element={guarded(<Invitations />)} />
      <Route path="/events/:eventId/themes" element={guarded(<Themes />)} />
      <Route path="/events/:eventId/sustainability" element={guarded(<Checklist kind="eco" />)} />
      <Route path="/events/:eventId/accessibility" element={guarded(<Checklist kind="access" />)} />
      <Route path="/events/:eventId/live" element={guarded(<Live />)} />
      <Route path="/events/:eventId/team" element={guarded(<Team />)} />
      <Route path="/events/:eventId/analytics" element={guarded(<Analytics />)} />
      <Route path="/events/:eventId/report" element={guarded(<Report />)} />
      <Route path="/events/:eventId/versions" element={guarded(<Versions />)} />
      <Route path="/events/:eventId/scenarios" element={guarded(<Scenarios />)} />
      <Route path="/events/:eventId/venue" element={guarded(<Venue />)} />
      <Route path="/events/:eventId/voice" element={guarded(<Voice />)} />
      <Route path="/join/:token" element={guarded(<Join />)} />
      <Route path="/checkin/:token" element={guarded(<CheckIn />)} />
      <Route path="/rsvp/:token" element={<Rsvp />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}