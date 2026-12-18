// APIキーの型定義とモック・ローカル管理用フック
import { useState } from "react";
import type { AccountRole } from "../../types";

export interface ApiKeyItem {
  id: string;
  name: string;
  role: "senior" | "staff" | "user";
  expiry: string | null; // "YYYY-MM-DD" または null（無期限・永久）
  secretKey: string; // マスク表示または生成されたキー
}

interface Props {
  titleId: string;
  myRole: AccountRole;
}

export function useApiKeys(initialKeys: ApiKeyItem[], myRole: AccountRole) {
  // シニア以上のロール判定: root または senior_staff
  const canManage = myRole === "root" || myRole === "senior_staff";

  const [keys, setKeys] = useState<ApiKeyItem[]>(initialKeys);

  const addKey = (name: string, role: "senior" | "staff" | "user", expiry: string | null) => {
    if (!canManage) return "Permission denied. Senior staff or Root admin required.";
    if (!name.trim()) return "Key name is required.";
    // 30文字以上の強固なAPIキーをランダム生成
    const randomPart1 = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    const randomPart2 = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    const generatedSecret = `iz_${role}_${randomPart1}${randomPart2}`; // 30文字以上に収まる

    const newKey: ApiKeyItem = {
      id: `key-${Date.now()}`,
      name: name.trim(),
      role,
      expiry: expiry || null,
      secretKey: generatedSecret,
    };
    setKeys([newKey, ...keys]);
    return null;
  };

  const updateKey = (id: string, name: string, role: "senior" | "staff" | "user", expiry: string | null) => {
    if (!canManage) return "Permission denied. Senior staff or Root admin required.";
    if (!name.trim()) return "Key name is required.";
    const updated = keys.map((k) => (k.id === id ? { ...k, name: name.trim(), role, expiry: expiry || null } : k));
    setKeys(updated);
    return null;
  };

  const deleteKey = (id: string) => {
    if (!canManage) return "Permission denied. Senior staff or Root admin required.";
    const updated = keys.filter((k) => k.id !== id);
    setKeys(updated);
    return null;
  };

  return { keys, canManage, addKey, updateKey, deleteKey };
}
