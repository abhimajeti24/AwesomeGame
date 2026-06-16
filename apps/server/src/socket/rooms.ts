// Personal room name so the server can push to a specific user's sockets
// (e.g. game_invite, or per-recipient game state in sequential games).
export const userRoom = (userId: string) => `user:${userId}`;
