export async function GET() {
  const content = 'User-agent: *\nDisallow: /\n';
  return new Response(content, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

