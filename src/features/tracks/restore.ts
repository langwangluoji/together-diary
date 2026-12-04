import { open } from "../relay/crypto";
import { validatePoint } from "./model";
export async function restoreTrackArchive(
  filename: string,
  raw: string,
  ownerId: string,
  passphrase: string,
) {
  const id = filename.replace(/\.json$/i, "");
  if (
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
    raw.length > 16777216
  )
    throw new Error("请选择 track 文件夹中未改名的归档 JSON（最大 16 MiB）");
  const data = await open<{
    format: string;
    version: number;
    points: unknown[];
  }>({ id, owner_id: ownerId, kind: "track" }, JSON.parse(raw), passphrase);
  if (
    data.format !== "together-tracks" ||
    data.version !== 1 ||
    !Array.isArray(data.points) ||
    data.points.length > 10000
  )
    throw new Error("轨迹归档格式无效");
  return data.points.map(validatePoint);
}
