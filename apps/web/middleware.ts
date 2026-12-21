import { auth } from '@/lib/auth/server';

// Protect only authenticated account routes; keep music discovery pages public.
export default auth.middleware({
  loginUrl: '/auth/sign-in',
});

export const config = {
  matcher: ['/account/:path*'],
};
