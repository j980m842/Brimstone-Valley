// The version of the conversation between the game and the duel server.
// Bump PROTOCOL_VERSION when a server change means older copies of the game
// can no longer play online correctly (changed messages or request shapes).
// Copies with a lower number are told to reload; on game sites that host
// their own copy (itch.io and the like), that copy needs a new upload.
export const PROTOCOL_VERSION = 1;
