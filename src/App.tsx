import ContextHelp from "./components/ContextHelp"
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { useAuth } from "@/hooks/useAuth"
import SalesInboxPage from './pages/SalesInboxPage'
import ColleagueAccessPage from './pages/ColleagueAccessPage'
import Home from './pages/Home'
import Login from "./pages/Login"
import NotFound from "./pages/NotFound"
import CicliPage from "./pages/CicliPage"
import CicloEditorPage from "./pages/CicloEditorPage"
import CycleExcelImportWizardPage from "./pages/CycleExcelImportWizardPage"
import BandelleTPage from "./pages/BandelleTPage"
import BandelleVenetaPage from "./pages/BandelleVenetaPage"
import BandellePriceListsPage from "./pages/BandellePriceListsPage"
import PreventiviPage from "./pages/PreventiviPage"
import PreventivoEditorPage from "./pages/PreventivoEditorPage"
import OffertePage from "./pages/OffertePage"
import OffertaEditorPage from "./pages/OffertaEditorPage"
import ImportaStorico from "./pages/ImportaStorico"
import FeedbackAdminPage from "./pages/FeedbackAdminPage"

function ProtectedRoute({ children, workForm = false }: { children: React.ReactNode; workForm?: boolean }) {
  const { user, isLoading } = useAuth({ redirectOnUnauthenticated: false });

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
      </div>
    );
  }

  if (!user) {
    const returnUrl = encodeURIComponent(window.location.pathname + window.location.search);
    return <Navigate to={`/login?redirect_to=${returnUrl}`} replace />;
  }

  if(user.commercialOnly && !/^\/commerciale(?:\/\d+)?$/.test(window.location.pathname))return <Navigate to="/commerciale" replace/>;
  if(window.location.pathname==="/commerciale/accessi" && user.role!=="admin")return <Navigate to="/commerciale" replace/>;
  return workForm ? <ContextHelp>{children}</ContextHelp> : <>{children}</>;
}

// A data router allows robust navigation blocking for unsaved quote drafts,
// including internal links and the browser Back/Forward buttons.
const router = createBrowserRouter([
  {path:"/commerciale",element:<ProtectedRoute><SalesInboxPage/></ProtectedRoute>},
  {path:"/commerciale/accessi",element:<ProtectedRoute><ColleagueAccessPage/></ProtectedRoute>},
  {path:"/commerciale/:id",element:<ProtectedRoute><SalesInboxPage/></ProtectedRoute>},
  {path:"/", element:<ProtectedRoute><Home /></ProtectedRoute>},
  {path:"/login", element:<Login />},
  {path:"/cicli", element:<ProtectedRoute><CicliPage /></ProtectedRoute>},
  {path:"/cicli/import-excel", element:<ProtectedRoute><CycleExcelImportWizardPage /></ProtectedRoute>},
  {path:"/cicli/new", element:<ProtectedRoute workForm><CicloEditorPage /></ProtectedRoute>},
  {path:"/cicli/:id", element:<ProtectedRoute workForm><CicloEditorPage /></ProtectedRoute>},
  {path:"/bandelle-t", element:<ProtectedRoute workForm><BandelleTPage /></ProtectedRoute>},
  {path:"/bandelle-t/listini", element:<ProtectedRoute><BandellePriceListsPage family="t" /></ProtectedRoute>},
  {path:"/bandelle-veneta", element:<ProtectedRoute workForm><BandelleVenetaPage /></ProtectedRoute>},
  {path:"/bandelle-veneta/listini", element:<ProtectedRoute><BandellePriceListsPage /></ProtectedRoute>},
  {path:"/preventivi", element:<ProtectedRoute><PreventiviPage /></ProtectedRoute>},
  {path:"/preventivi/new", element:<ProtectedRoute workForm><PreventivoEditorPage /></ProtectedRoute>},
  {path:"/preventivi/:id", element:<ProtectedRoute workForm><PreventivoEditorPage /></ProtectedRoute>},
  {path:"/offerte", element:<ProtectedRoute><OffertePage /></ProtectedRoute>},
  {path:"/offerte/new", element:<ProtectedRoute workForm><OffertaEditorPage /></ProtectedRoute>},
  {path:"/offerte/:id", element:<ProtectedRoute workForm><OffertaEditorPage /></ProtectedRoute>},
  {path:"/importa-storico", element:<ProtectedRoute><ImportaStorico /></ProtectedRoute>},
  {path:"/segnalazioni", element:<ProtectedRoute><FeedbackAdminPage /></ProtectedRoute>},
  {path:"*", element:<NotFound />},
]);

export default function App() {
  return <RouterProvider router={router}/>;
}
