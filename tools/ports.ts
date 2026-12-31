/** Every local port derives from BML_PORT_BASE so that several checkouts can run at once. */
const base = Number(process.env.BML_PORT_BASE ?? 7400);
if (!Number.isInteger(base) || base < 1024 || base > 65_000) throw new Error('BML_PORT_BASE must be a port number');

export const ports = { postgres: base, valkey: base + 1, server: (index: number) => base + 10 + index, client: base + 20 };
