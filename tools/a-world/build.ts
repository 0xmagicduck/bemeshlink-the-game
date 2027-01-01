/** Address of the latest daily build of the planet by Protomaps. */
export async function latestBuild(): Promise<string> {
  const list = (await (await fetch('https://build-metadata.protomaps.dev/builds.json')).json()) as { key: string }[];
  const key = list.map((b) => b.key).filter((k) => /^\d{8}\.pmtiles$/.test(k)).toSorted().at(-1);
  if (!key) throw new Error('no build listed');
  return `https://build.protomaps.com/${key}`;
}
