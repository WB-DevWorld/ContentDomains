// Share to Matlao lands here only when the app worker is not running (M-078).
// The worker normally receives the shared files; without it, open Studio with a note.
// A relative Location keeps the public address, whatever host the server sees behind the proxy.
const toStudio = () => new Response(null, { status: 303, headers: { Location: "/studio/?shared=none" } });
export const POST = toStudio;
export const GET = toStudio;
