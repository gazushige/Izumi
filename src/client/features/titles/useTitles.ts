// タイトル一覧の取得・選択・作成・更新・削除（API通信と状態管理）を担当するフック。
// 作成・更新・削除は、成功なら null、失敗なら画面に出すメッセージを返す。
import { useEffect, useState } from "react";
import type { GameTitle } from "../../types";
import { normalizeTitle, type RawTitle } from "./normalizeTitle";
import type { ApiKeyItem } from "./ApiKeyManager";

// 一覧の取得前に表示する仮のタイトル
const PLACEHOLDER: GameTitle = {
  id: "default", name: "Loading...", environment: "Development",
  activePlayersToday: 0, totalRegisteredPlayers: 0, activeEndpoints: 0,
  serverStatus: "Normal", masterVersion: "1.0.0", dbUsage: "0 MB",
  apiKeys: [], dateResetHourUtc: 0, maxPlayers: 1,
  titleData: []
};

// API を呼び出す。失敗時は理由をログに出して null を返す
async function request(url: string, method: string, body?: unknown) {
  try {
    const res = await fetch(url, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return res;
    console.error(`${method} ${url} failed:`, res.status, await res.text());
  } catch (err) {
    console.error(`${method} ${url} error:`, err);
  }
  return null;
}

export function useTitles(userId: string | undefined) {
  const [titles, setTitles] = useState<GameTitle[]>([]);
  const [selectedId, setSelectedId] = useState("");

  // ログインユーザーが変わるたびに一覧を取得し、先頭（最後に編集したタイトル）を選択する
  useEffect(() => {
    if (!userId) {
      setTitles([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await request("/api/admin/titles", "GET");
      if (!res) return;
      const data = (await res.json()) as { titles?: RawTitle[] };
      if (cancelled || !data.titles || data.titles.length === 0) return;
      const list = data.titles.map(normalizeTitle);
      setTitles(list);
      setSelectedId(list[0].id);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const currentTitle = titles.find((x) => x.id === selectedId) ?? titles[0] ?? PLACEHOLDER;

  /** 新規作成し、作成したタイトルを選択する */
  const createTitle = async (name: string) => {
    const res = await request("/api/admin/titles", "POST", { name: name.trim() });
    if (!res) return "Failed to create title";
    const data = (await res.json()) as { title?: RawTitle };
    if (data.title) {
      const created = normalizeTitle(data.title);
      setTitles((prev) => [created, ...prev]);
      setSelectedId(created.id);
    }
    return null;
  };

  /** 選択中のタイトルの名称・環境・APIキー一覧・日付切り替え時刻・最大プレイヤー数を更新する */
  const updateTitle = async (
    name: string,
    environment: string,
    apiKeys: ApiKeyItem[],
    dateResetHourUtc: number,
    maxPlayers: number,
    maxInventorySlotsPerPlayer: number,
    titleData: Array<{ id: string; key: string; value: string; readPermission: string }>
  ) => {
    const res = await request(`/api/admin/titles/${currentTitle.id}`, "PUT", { name, environment, apiKeys, dateResetHourUtc, maxPlayers, titleData });
    if (!res) return "Failed to update title";
    const data = (await res.json()) as { title?: RawTitle };
    if (data.title) {
      const updated = normalizeTitle(data.title);
      setTitles((prev) => prev.map((x) => (x.id === currentTitle.id ? updated : x)));
    }
    return null;
  };

  /** 選択中のタイトルを削除し、残りの先頭を選択する（最後の1件は削除不可） */
  const deleteTitle = async () => {
    if (titles.length <= 1) return "Cannot delete the last remaining title.";
    const res = await request(`/api/admin/titles/${currentTitle.id}`, "DELETE");
    if (!res) return "Failed to delete title";
    const remaining = titles.filter((x) => x.id !== currentTitle.id);
    setTitles(remaining);
    setSelectedId(remaining[0].id);
    return null;
  };

  return { titles, currentTitle, selectTitle: setSelectedId, createTitle, updateTitle, deleteTitle };
}