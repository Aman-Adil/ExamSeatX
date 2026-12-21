import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/layout/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import DepartmentsHodPage from './pages/admin/DepartmentsHodPage';
import CyclesSessionsPage from './pages/admin/CyclesSessionsPage';
import BlocksRoomsPage from './pages/admin/BlocksRoomsPage';
import AuditTrackerPage from './pages/admin/AuditTrackerPage';
import StudentsImportPage from './pages/admin/StudentsImportPage';
import ConflictGroupsPage from './pages/admin/ConflictGroupsPage';
import AllocationStudioPage from './pages/admin/AllocationStudioPage';
import ExportsPage from './pages/admin/ExportsPage';
import SnapshotsAuditLogPage from './pages/admin/SnapshotsAuditLogPage';
import FacultyRoomsPage from './pages/faculty/FacultyRoomsPage';
import FacultyVerifyRoomPage from './pages/faculty/FacultyVerifyRoomPage';
import StudentLookupPage from './pages/public/StudentLookupPage';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'ADMIN' ? '/office' : '/faculty'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RootRedirect />} />

          {/* Separate Portal Login Routes */}
          <Route path="/login" element={<LoginPage defaultPortal="office" />} />
          <Route path="/office/login" element={<LoginPage defaultPortal="office" />} />
          <Route path="/faculty/login" element={<LoginPage defaultPortal="faculty" />} />

          {/* Zero-Login Student Seat Finder */}
          <Route path="/lookup" element={<StudentLookupPage />} />
          <Route path="/lookup/:sessionId" element={<StudentLookupPage />} />

          {/* Exam Cell Office Portal */}
          <Route path="/office" element={<ProtectedRoute allowedRoles={['ADMIN']}><AdminDashboardPage /></ProtectedRoute>} />
          <Route path="/office/departments" element={<ProtectedRoute allowedRoles={['ADMIN']}><DepartmentsHodPage /></ProtectedRoute>} />
          <Route path="/office/cycles" element={<ProtectedRoute allowedRoles={['ADMIN']}><CyclesSessionsPage /></ProtectedRoute>} />
          <Route path="/office/facilities" element={<ProtectedRoute allowedRoles={['ADMIN']}><BlocksRoomsPage /></ProtectedRoute>} />
          <Route path="/office/tracker" element={<ProtectedRoute allowedRoles={['ADMIN']}><AuditTrackerPage /></ProtectedRoute>} />
          <Route path="/office/students" element={<ProtectedRoute allowedRoles={['ADMIN']}><StudentsImportPage /></ProtectedRoute>} />
          <Route path="/office/conflicts" element={<ProtectedRoute allowedRoles={['ADMIN']}><ConflictGroupsPage /></ProtectedRoute>} />
          <Route path="/office/allocation" element={<ProtectedRoute allowedRoles={['ADMIN']}><AllocationStudioPage /></ProtectedRoute>} />
          <Route path="/office/exports" element={<ProtectedRoute allowedRoles={['ADMIN']}><ExportsPage /></ProtectedRoute>} />
          <Route path="/office/snapshots" element={<ProtectedRoute allowedRoles={['ADMIN']}><SnapshotsAuditLogPage /></ProtectedRoute>} />

          {/* Keep /admin redirecting smoothly to /office */}
          <Route path="/admin/*" element={<Navigate to="/office" replace />} />

          {/* Faculty & HOD Portal (Phone-friendly, works on laptop too) */}
          <Route path="/faculty" element={<ProtectedRoute allowedRoles={['FACULTY', 'HOD']}><FacultyRoomsPage /></ProtectedRoute>} />
          <Route path="/faculty/assignments/:assignmentId" element={<ProtectedRoute allowedRoles={['FACULTY', 'HOD']}><FacultyVerifyRoomPage /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
