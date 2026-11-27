export const dynamic = 'force-dynamic';

export async function POST() {
  const response = Response.json({
    success: true,
    message: 'Logged out successfully',
  });

  // Clear both cookies immediately
  const clearCookie = 'HttpOnly; Path=/; Max-Age=0; SameSite=Lax';
  response.headers.append('Set-Cookie', `crm_token=; ${clearCookie}`);
  response.headers.append('Set-Cookie', `admin_token=; ${clearCookie}`);

  return response;
}
