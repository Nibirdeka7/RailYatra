import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="card mx-auto max-w-md py-12 text-center space-y-4">
      <h1 className="text-4xl font-extrabold text-primary-900">404</h1>
      <p className="text-sm text-gray-600">This station or route could not be found.</p>
      <Link to="/" className="btn-primary">
        Return Home
      </Link>
    </div>
  );
}
