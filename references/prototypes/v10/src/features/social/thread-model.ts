export type ThreadComment = {
  id: string;
  author: string;
  body: string;
  parentId: string | null;
  addressedTo?: string;
  ownerId?: string;
  local: boolean;
  createdAt: number;
  deleted?: boolean;
};

export const maxCommentLength = 500;

// These are authored examples for fictional accounts, never estimates of real engagement.
const sampleConversations: Record<string, [string, string, string, string]> = {
  "soft-knotless-braids": [
    "Adwoa K.",
    "Can I save this parting as a reference for a shorter set?",
    "Ama Mensah",
    "Yes! The parting is the detail I wanted to show here.",
  ],
  "sculpted-coils": [
    "Esi Owusu",
    "The shape reads so well from this angle.",
    "Naa Adjei",
    "Thank you, Esi. I chose the side view for exactly that reason.",
  ],
  "low-taper-fade": [
    "Kofi D.",
    "Love the detail around the ear. Is that the low taper?",
    "Kojo Asare",
    "Exactly. That transition is what I wanted this photo to show.",
  ],
  "copper-locs": [
    "Abena Quaye",
    "Saving this colour for my next consultation.",
    "Naa Adjei",
    "I love seeing which colours people bring in for reference.",
  ],
  "contour-cornrows": [
    "Naa Adjei",
    "Those curves look so good together.",
    "Esi Owusu",
    "Thank you! The change of direction is my favourite part.",
  ],
  "silk-press-bob": [
    "Ama Mensah",
    "That outline is beautiful. Saving this one.",
    "Abena Quaye",
    "Thank you, Ama!",
  ],
};

const fixtureLikes: Record<string, number> = {
  "soft-knotless-braids": 24,
  "sculpted-coils": 18,
  "low-taper-fade": 12,
  "copper-locs": 16,
  "contour-cornrows": 21,
  "silk-press-bob": 14,
};

export function sampleLikes(slug: string) {
  return Object.hasOwn(fixtureLikes, slug) ? fixtureLikes[slug] : 0;
}

export function sampleThread(slug: string): ThreadComment[] {
  const example = Object.hasOwn(sampleConversations, slug)
    ? sampleConversations[slug]
    : null;
  if (!example) return [];
  const parentId = "sample:" + slug;
  return [
    {
      id: parentId,
      author: example[0],
      body: example[1],
      parentId: null,
      local: false,
      createdAt: 0,
    },
    {
      id: parentId + ":reply",
      author: example[2],
      body: example[3],
      parentId,
      local: false,
      createdAt: 1,
    },
  ];
}

export function buildComment(
  id: string,
  text: string,
  parentId: string | null,
  thread: ThreadComment[],
  createdAt: number,
): ThreadComment | null {
  const body = text.trim();
  if (
    !body ||
    body.length > maxCommentLength ||
    !id.startsWith("local:") ||
    !Number.isFinite(createdAt) ||
    thread.some((item) => item.id === id)
  )
    return null;
  if (parentId === null)
    return { id, author: "You", body, parentId, local: true, createdAt };
  const target = thread.find((item) => item.id === parentId && !item.deleted);
  if (!target) return null;
  const parent = thread.find((item) => item.id === target.parentId);
  const atThirdLevel = Boolean(parent?.parentId);
  return {
    id,
    author: "You",
    body,
    parentId: atThirdLevel ? target.parentId : target.id,
    addressedTo: target.id,
    local: true,
    createdAt,
  };
}

export function parseLocalComment(
  id: string,
  raw: string,
): ThreadComment | null {
  // Ignore stale or malformed browser data and never interpret it as a sample author.
  try {
    const value = JSON.parse(raw);
    if (
      !value ||
      !id.startsWith("local:") ||
      (value.parentId !== null && typeof value.parentId !== "string") ||
      (value.deleted !== undefined && typeof value.deleted !== "boolean") ||
      typeof value.body !== "string" ||
      value.body.length > maxCommentLength ||
      (!value.deleted && !value.body.trim()) ||
      typeof value.createdAt !== "number" ||
      !Number.isFinite(value.createdAt)
    )
      return null;
    return {
      id,
      author: "You",
      body: value.deleted ? "" : value.body,
      parentId: value.parentId,
      ownerId: typeof value.ownerId === "string" ? value.ownerId : undefined,
      addressedTo:
        typeof value.addressedTo === "string" ? value.addressedTo : undefined,
      local: true,
      createdAt: value.createdAt,
      deleted: value.deleted === true,
    };
  } catch {
    return null;
  }
}

export type ThreadGroup = {
  parent: ThreadComment;
  replies: ThreadComment[];
  children: ThreadGroup[];
};

export function displayThread(
  sample: ThreadComment[],
  local: ThreadComment[],
): ThreadGroup[] {
  const combined = [...sample, ...local].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );
  const byParent = new Map<string | null, ThreadComment[]>();
  for (const item of combined) {
    if (item.id === item.parentId) continue;
    const siblings = byParent.get(item.parentId);
    if (siblings) siblings.push(item);
    else byParent.set(item.parentId, [item]);
  }
  function branch(parent: ThreadComment, level: number): ThreadGroup | null {
    const children =
      level >= 3
        ? []
        : (byParent.get(parent.id) ?? []).flatMap(
            (item) => branch(item, level + 1) ?? [],
          );
    return parent.deleted && !children.length
      ? null
      : {
          parent,
          children,
          replies: children.map((item) => item.parent),
        };
  }
  return (byParent.get(null) ?? []).flatMap((item) => branch(item, 1) ?? []);
}

export const topLevelPageSize = 8;
export const replyPageSize = 2;

export function commentPathIds(
  target: string | null,
  byId: ReadonlyMap<string, ThreadComment>,
) {
  const ids = new Set<string>();
  let item = target ? byId.get(target) : undefined;
  while (item && !ids.has(item.id)) {
    ids.add(item.id);
    item = item.parentId ? byId.get(item.parentId) : undefined;
  }
  return ids;
}

export function commentPage(
  groups: ThreadGroup[],
  limit: number,
  revealed: ReadonlySet<string>,
) {
  const visible = groups.slice(0, limit);
  // Include only the addressed branch when it falls outside a page; earlier siblings stay paginated.
  if (revealed.size)
    for (let i = limit; i < groups.length; i++) {
      if (revealed.has(groups[i].parent.id)) visible.push(groups[i]);
    }
  return { visible, remaining: groups.length - visible.length };
}
