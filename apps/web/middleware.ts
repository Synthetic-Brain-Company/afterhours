import { auth } from '@/lib/auth/server';

// Protect authenticated user and administrator routes; keep public discovery open.
export default auth.middleware({
  loginUrl: '/auth/sign-in',
});

export const config = {
  matcher: ['/account/:path*', '/admin/:path*'],
};
