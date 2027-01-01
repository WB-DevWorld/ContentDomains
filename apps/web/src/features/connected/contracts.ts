export type Plan = "Free" | "Basic" | "Plus" | "Pro" | "Max" | "Ultra";
export type Account = { id: string; displayName: string; kind: string; plan: Plan; /** A Matlao-curated account a staff member has switched into (M-020). */ managed?: boolean;
  /** Where the member lives, when Matlao knows it (M-129). */
  country?: string;
  /** Organisation context only (M-027): local role mapped from AccessLobby, and the owner's stated type. */
  role?: "owner" | "editor" | "viewer"; organizationType?: { type: string | null; label: string | null; businessCategory: string | null; verification: "self_described"; source: string } | null };
export type Session = {
  account: Account;
  user: { id: string; displayName: string };
  csrfToken: string;
  /** Current authority deadline, not a promise that an expired session can renew. */
  expiresAt?: string;
  /** Present only when AccessLobby said this sign-in used a password and nothing else. */
  twoStepUrl?: string;
  /** They set it up from Matlao since they last entered their password (M-225). */
  twoStepSet?: true;
  capabilities: {
    publishing: boolean;
    media: boolean;
    enquiries: boolean;
    commerce: boolean;
    promotions: boolean;
    organizationManagement: boolean;
    editorialReview?: boolean;
    /** Admin only: choose the article writer and see its cost (M-019). */
    platformSettings?: boolean;
    /** Account managers: create curated accounts and switch into them (M-020). */
    accountManagement?: boolean;
    /** What this person's staff roles let them do in money, campaigns and the shop (M-146). */
    staffDuties?: string[];
    /** The server lets people act for their AccessLobby organisations (M-027). */
    organizations?: boolean;
    /** What is sold to this person where they are (M-235). */
    sales?: ("plans" | "promotions" | "ads")[];
  };
};
export type Collection = { id: string; name: string; visibility?: "public" | "private" | "person" | "link" };
/** provisional: a member-added place waiting for staff review; usable on that member's own posts (M-088). */
export type Place = { id: string; name: string; parentName?: string; regionName?: string; countryCode: string; provisional?: boolean; latitude?: number; longitude?: number; distanceMeters?: number; /** Of broad places only: a region or a country is wider than a location filter reads. */ kind?: string };
export type PlaceSearch = { items: Place[]; broad?: Place[]; suggestions?: Place[] };
export type MediaItem = {
  id: string;
  /** What the photo or video shows, from Studio (M-105). Used as its text alternative. */
  description?: string;
  kind: "image" | "video" | "audio";
  status: "pending" | "uploaded" | "processing" | "ready" | "failed";
  /** Audio only: true once the recording belongs to a post. Narrations are single-use. */
  usedAsNarration?: boolean;
  usedOnPost?: boolean;
  /** Now a profile picture, or on a product or service (M-186). */
  usedElsewhere?: boolean;
  /** On a public post, product or service now, so everyone has already been shown it (M-231). */
  shownPublicly?: boolean;
  /** This photo is the account's profile picture now. */
  profilePicture?: boolean;
  /** M-037: the owner's own setting for this file. Absent means public. */
  privacy?: { visibility: "public" | "private" | "person" | "link"; sharedWith?: { id: string; displayName: string; handle?: string | null }[]; linkKey?: string; follows?: "collection" | "post" };
  fileName?: string;
  contentType?: string;
  byteLength?: number;
  durationSeconds?: number | null;
  /** Audio only: 0-100 loudness bars measured by the worker (0033). */
  waveform?: number[];
  width?: number;
  height?: number;
  url?: string;
  transcript?: string;
  /** A post's voice note: its transcript is still being made. */
  transcriptPending?: boolean;
  /** Owner-only recovery hints. Absent on public projections and processing failures. */
  uploadRecovery?: "pending" | "expired";
  uploadExpiresAt?: string;
  /** A small, unobtrusive note on AI-made photos (M-030). */
  madeWithAi?: boolean;
  /** The 720-pixel Data Saver rendition and its real size, when it exists. */
  smallUrl?: string; smallWidth?: number; smallHeight?: number;
  /** Video only: a still of the clip's first frame (720 pixels wide at most), when the worker made one. */
  posterUrl?: string; posterWidth?: number; posterHeight?: number;
};
export type Post = {
  id: string;
  /** v10 Studio details (M-105), all optional. stylingCredit is the credited name. */
  title?: string;
  styleCategory?: string;
  stylingCredit?: string;
  accountId: string;
  /** M-037: set when the post is not public; privacy only for the owner. */
  visibility?: "private" | "person" | "link";
  privacy?: { visibility: "public" | "private" | "person" | "link"; sharedWith?: { id: string; displayName: string; handle?: string | null }[]; linkKey?: string; follows?: "collection" | "post" };
  domainId?: string;
  status: "processing" | "published" | "needs_review" | "failed" | "removed" | "hidden" | "returned";
  caption: string;
  /** Owner only: why the post is held, hidden or back in draft. */
  processingMessage?: string;
  createdAt: string;
  publishedAt?: string;
  author: { id: string; displayName: string; /** Shown as "Curated by Matlao". */ curated?: boolean; /** M-173: people can ask about this look. */ takesAsks?: boolean };
  collection?: Collection;
  hashtags?: string[];
  place?: Place;
  media: MediaItem[];
  narration?: MediaItem;
  narrationVisibility: "public" | "private";
  privateContext?: string;
  article?: string;
  articleOrigin?: "human_reviewed" | "ai_assisted" | string;
  /** The post is live and its article is still being written (M-023). */
  articlePending?: boolean;
  /** Set once the creator has edited an AI-assisted article. */
  articleEditedAt?: string;
  /** Owner only: who wrote the article, in order: ai, regenerated, staff, review, creator (M-025). */
  articleSources?: string[];
  /** Owner only: when the creator approved or edited the article, locking staff edits. */
  articleApprovedAt?: string;
  /** Owner only, on the post's own page (M-233): whose words are shown, and whether the AI's article is older than them. */
  words?: { writtenBy: "creator" | "matlao" | null; correctedAt?: string; articleBehind?: boolean; articleRewriting?: boolean; articleRewriteFailed?: boolean };
  /** Owner only: guards article edits against another tab's change. */
  version?: number;
  ownOfferingKind?: "product" | "service";
  /** M-220: the product or service its author shows in the post: their own, or somebody else's they recommend. */
  attached?: AttachedOffering;
  /** M-220: providers who added a service of their own, never part of what the author says. `name`: the first of them. */
  otherServices?: { count: number; name: string };
  likeCount?: number;
  commentCount?: number;
  liked?: boolean;
  saved?: boolean;
  authorFollowed?: boolean;
  latestComment?: { id: string; accountId: string; displayName: string; body: string };
};
export type CoverImage = { url: string; postId?: string; width?: number; height?: number };
export type PublicPerson = { id: string; displayName: string; handle?: string; publishedCount?: number; kind?: string; curated?: boolean; followedByViewer?: boolean; collections?: string[];
  followerCount?: number; portraitUrl?: string; covers?: CoverImage[] };
export type FeedPage = Page<Post> & {
  mode?: "discover" | "following" | "surprise";
  seed?: number;
  followingCount?: number;
  following?: PublicPerson[];
  people?: PublicPerson[];
  places?: Place[];
  tags?: string[];
  /** False only for a signed-in viewer who has not chosen or skipped the styles they like (M-146). */
  interestsAsked?: boolean;
};
export type ProfileBioPart = { text: string; href?: string };
export type ProfileCover = { url: string; width?: number; height?: number };
export type PublicProfile = {
  /** M-100: set when the account is deactivated; nothing else about it is shown. */
  deactivated?: { by: "owner" | "moderation" | "unavailable"; at: string; message: string };
  account: { id: string; displayName: string; kind: string; handle: string | null; location: string; portraitUrl?: string; curated?: boolean; takesAsks?: boolean; organizationType?: { type: string | null; label: string | null; businessCategory: string | null; verification: "self_described"; source: string } };
  bio: ProfileBioPart[];
  followerCount: number;
  followingCount: number;
  followedByViewer: boolean;
  collectionCount: number;
  postCount: number;
  collections: { id: string; name: string; publishedCount: number; covers: ProfileCover[]; coverUrl?: string }[];
  nextCursor?: string | null;
  posts: Post[];
  editable?: {
    bio: string;
    handle: string | null;
    portraitAssetId: string | null;
    /** The photo's own privacy keeps the profile picture from other people. */
    portraitHidden?: boolean;
    bioLimit: number;
    linksAllowed: boolean;
    bioHidden: boolean;
    /** Matlao hid the photo and bio from others after review. */
    hiddenByMatlao?: boolean;
    /** M-109: personal members set their Matlao name here, once every 14 days. */
    displayName?: string;
    nameEditable?: boolean;
    nameChangeAvailableAt?: string;
  };
};
export type PublicCollection = { collection: { id: string; name: string; visibility?: "public" | "private" | "person" | "link"; owner: { id: string; displayName: string } }; items: Post[]; nextCursor?: string | null };
export type Notification = { id: string; kind: string; title: string; body: string; postId?: string | null; /** The page it is about (M-146). */ link?: { href: string; label: string } | null; createdAt: string; readAt?: string | null };
export type Thread = {
  id: string;
  /** Null when the message is about a look or a person, not a listing (M-173). */
  offeringId: string | null;
  postId?: string | null;
  status: "new" | "responded" | "closed" | "reported";
  createdAt: string;
  updatedAt?: string;
  /** The other person wrote something this account has not opened yet. */ unread?: boolean;
  sender: { id: string; displayName: string };
  recipient: { id: string; displayName: string };
  offering: { id?: string; name: string; kind: "product" | "service" | "look" | "person"; description?: string; place?: Place };
  messages?: Message[];
};
/** message is null once Matlao hid or removed it after a report. */
export type Message = { id: string; accountId: string; message: string | null; moderated?: boolean; reported?: boolean; createdAt: string };
export type Offering = {
  id: string; accountId: string; kind: "product" | "service"; name: string; description: string;
  status: string; version: number; owner: OfferingOwner; place: Place;
  serviceAreas: Place[]; media: MediaItem[]; action: "enquiry";
  /** M-081: optional "From" price in minor units (pesewas for GHS) and approximate time. */
  price?: { minor: number; currency: string } | null; durationMinutes?: number | null; /** M-173: the seller goes to the client. */ homeVisits?: boolean;
  /** M-220: a service whose provider lets others show it in their posts. */ recommendable?: boolean;
  /** Only when somebody has reviewed it. */ reviews?: { count: number; average: number };
};
export type OfferingOwner = { id: string; displayName: string; organization?: boolean };
/** M-220: enough to show an offering before anybody opens it. */
export type OfferingSummary = Pick<Offering, "id" | "accountId" | "kind" | "name" | "owner" | "price" | "durationMinutes" | "homeVisits" | "reviews"> & { bookable?: boolean; photo?: MediaItem };
/** `recommended`: the author chose somebody else's service. `paid`: and says that they get something for it. */
export type AttachedOffering = OfferingSummary & { recommended?: boolean; paid?: boolean };
/** `third_party_service`: a provider added their own service to somebody else's post. `recommendedBy`: how many members recommend it. */
export type Attachment = { id: string; postId: string; kind: "own" | "recommended" | "third_party_service"; pinned: boolean; offering: Offering; paid?: boolean; recommendedBy?: number };
export type ReviewPost = Post & { version: number };
export type ReviewQueueData = {
  manualReview: true;
  posts: Pick<ReviewPost, "id" | "version" | "status" | "caption" | "createdAt" | "author" | "place" | "narrationVisibility">[];
  reports: { id: string; postId: string; postTitle?: string; reason: string; details: string; status: string; createdAt: string;
    attachment?: { id: string; status: string | null; provider: string | null; service: { name: string | null; description: string }; relevanceNote: string | null } }[];
  placeRequests: { id: string; name: string; parentName: string; countryCode: string; status: string; createdAt: string; posts?: number; pin?: { latitude: number; longitude: number } | null }[];
  /** Live posts whose article the AI writer could not ground; staff write it (M-023). */
  articlesNeeded?: { id: string; title: string; owner: string; updatedAt: string }[];
  /** Another account's service on a post, waiting for staff before anyone else sees it. */
  serviceAttachments?: { id: string; postId: string; postTitle: string; creator: string; provider: string; providerPlan: string; service: { name: string; description: string }; relevanceNote: string; createdAt: string }[];
};
/** `othersMayAdd`: other providers may put a service of their own on this post. Only for signed-in members. */
export type Attachments = Page<Attachment> & { othersMayAdd?: boolean };
export type Page<T> = { items: T[]; nextCursor?: string | null };

export function parseSession(value: unknown): Session {
  if (!value || typeof value !== "object") throw new Error("Invalid session response.");
  const s = value as Partial<Session>;
  if (!s.account || !s.user || typeof s.account.id !== "string" || !s.account.id || typeof s.account.displayName !== "string" || typeof s.account.kind !== "string" ||
      !["Free", "Basic", "Plus", "Pro", "Max", "Ultra"].includes(s.account.plan) || typeof s.user.id !== "string" || !s.user.id || typeof s.user.displayName !== "string" ||
      typeof s.csrfToken !== "string" || !s.csrfToken || !s.capabilities ||
      (s.expiresAt !== undefined && (typeof s.expiresAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(s.expiresAt) || !Number.isFinite(Date.parse(s.expiresAt)))) ||
      ["publishing", "media", "enquiries"].some(key => typeof s.capabilities?.[key as keyof Session["capabilities"]] !== "boolean")) {
    throw new Error("Your session could not be confirmed. Please try again.");
  }
  return s as Session;
}
