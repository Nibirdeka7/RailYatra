import { Outlet, useLocation } from 'react-router-dom';
import { AssistantDrawer } from '../assistant/AssistantDrawer';
import { ToastViewport } from '../ui/Toast';
import { Footer } from './Footer';
import { Navbar } from './Navbar';

export function AppLayout() {
  const location = useLocation();
  const isFullHeightWorkspace = location.pathname === '/assistant';

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F7F9]">
      <Navbar />
      <main
        className={
          isFullHeightWorkspace
            ? 'flex-1 w-full'
            : 'mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8'
        }
      >
        <Outlet />
      </main>
      {!isFullHeightWorkspace && <Footer />}
      <AssistantDrawer />
      <ToastViewport />
    </div>
  );
}
