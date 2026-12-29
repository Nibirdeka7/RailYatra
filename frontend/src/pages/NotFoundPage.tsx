import { Link } from 'react-router-dom';
import { Button } from '../components/ui';

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-sm font-medium text-[#667085]">404</p>
      <h1 className="mt-2 font-display text-2xl font-semibold text-[#0B1220]">Page not found</h1>
      <p className="mt-1 text-sm text-[#667085]">
        The route you requested does not exist.
      </p>
      <Link to="/search" className="mt-6">
        <Button variant="primary">Back to search</Button>
      </Link>
    </div>
  );
}
