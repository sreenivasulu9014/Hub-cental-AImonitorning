import { Navigate } from "react-router-dom";
import { useAuth } from "@/lib/auth-context";

const Index = () => {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;
  return <Navigate to="/" replace />;
};

export default Index;
