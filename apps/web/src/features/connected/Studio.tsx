"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import RichText from "@/features/studio/RichText";
import { NarrationRecorder, VoiceGuide, type VoiceActivity } from "./NarrationRecorder";
import { api, ApiError, errorText } from "./api";
import { draftAbsenceChoice, draftLoadChoice, draftSaveAcknowledged } from "./draft-state";
import type { Collection, MediaItem, Page, Place, PlaceSearch, Post } from "./contracts";
import { MediaDeletion, mediaNoun } from "./media-removal";
import Icon from "@/components/Icon";
import { UploadPanel, mediaStatus, type UploadActivity } from "./Library";
import { isUsableUpload, postPath } from "./mode";
import { sharedParam, takeSharedFiles } from "./shared-files";
import { useResource } from "./resource";
import { articlesSpent, narrationNote, type MonthlyUse } from "./monthly-use";
import { AccountRequired, useSession } from "./session";
import { sessionWorkEpoch } from "./session-recovery";
import { Loading, Problem } from "./Shell";
import type { MapPoint } from "./LocationMap";
import "./v10-studio.css";
import { PlanHint } from "./plan-hint";
import "./studio-polish.css";
import "./community-cards.css";
import { markJustPostedForQuestion } from "./QuickQuestion";
import { styleCategories } from "./domains";
import { TranscriptCheck } from "./TranscriptCheck";
import { ServicePicker, type ServiceChoice } from "./ServicePicker";
import { addToPost, OWN_WORK_COLLECTION, ownWorkCollection, withNewUploads } from "./studio-start";

// The map library is large, so it loads only when a member opens a map (M-092).
const LocationMap = dynamic(() => import("./LocationMap"), { ssr: false, loading: () => <p className="ct-field-note">Loading map…</p> });

const countryCodes = "AF AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW".split(" ");
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const countries = countryCodes.map(code => ({ code, name: regionNames.of(code) || code })).sort((a, b) => a.name.localeCompare(b.name));
// v10 Studio details (M-105): optional title, style, credit, transcript and photo descriptions.
type Credit = { kind: "self" } | { kind: "other"; name: string } | null;
type Details = { title: string; styleCategory: string; stylingCredit: Credit; transcript: string; mediaDescriptions: Record<string, string>; /** M-220: the product or service the post shows. */ attach?: ServiceChoice };
const emptyDetails: Details = { title: "", styleCategory: "", stylingCredit: null, transcript: "", mediaDescriptions: {} };
function detailsOf(value?: Partial<Details> | null): Details {
  const credit = value?.stylingCredit;
  return {
    title: value?.title ?? "", styleCategory: value?.styleCategory ?? "", transcript: value?.transcript ?? "",
    stylingCredit: credit?.kind === "self" ? { kind: "self" } : credit?.kind === "other" ? { kind: "other", name: credit.name ?? "" } : null,
    mediaDescriptions: { ...(value?.mediaDescriptions ?? {}) },
    ...(value?.attach ? { attach: { offeringId: value.attach.offeringId, paid: value.attach.paid === true } } : {}),
  };
}
const emptyDraftFields = { caption: "", privateContext: "", mediaIds: [] as string[], narrationId: "", narrationVisibility: "public" as const, collectionId: "", placeId: "", details: emptyDetails };
const emptyDraftMark = JSON.stringify(emptyDraftFields);

function draftContentMark(draft: { caption?: string; privateContext?: string; mediaIds?: string[]; narrationId?: string | null; narrationVisibility?: string; collectionId?: string | null; place?: { id: string } | null; details?: Partial<Details> | null } | null) {
  return JSON.stringify({
    caption: draft?.caption ?? "",
    privateContext: draft?.privateContext ?? "",
    mediaIds: draft?.mediaIds ?? [],
    narrationId: draft?.narrationId ?? "",
    narrationVisibility: draft?.narrationVisibility === "private" ? "private" : "public",
    collectionId: draft?.collectionId ?? "",
    placeId: draft?.place?.id ?? "",
    details: detailsOf(draft?.details),
  });
}

type ServerDraft = {
  generation: string;
  version: number;
  caption: string;
  privateContext: string;
  mediaIds: string[];
  narrationId: string | null;
  narrationVisibility: "public" | "private";
  collectionId: string | null;
  place: { id: string; name: string; parentName?: string | null; countryCode: string; provisional?: boolean } | null;
  details?: Partial<Details> | null;
};

/** The collection and place of the member's newest post, which a new post starts with (M-174). */
type DraftStart = Pick<ServerDraft, "collectionId" | "place">;
const nothingToStartWith: DraftStart = { collectionId: null, place: null };
const placeOf = (place: ServerDraft["place"]): Place | null => place ? { id: place.id, name: place.name, parentName: place.parentName ?? undefined, countryCode: place.countryCode, ...(place.provisional ? { provisional: true } : {}) } : null;

const STEPS = ["Media", "Narration", "Details", "Review"] as const;

export default function ConnectedStudio() { return <AccountRequired preserveOnExpiry><StudioContent /></AccountRequired>; }

function StudioContent() {
  const { session, status } = useSession();
  const account = session!.account;
  const router = useRouter();
  const library = useResource<Page<MediaItem>>("/api/media", account.id);
  const collections = useResource<Page<Collection>>("/api/collections", account.id);
  const use = useResource<{ use: MonthlyUse | null }>("/api/billing/use", account.id).data?.use;
  // Domains open for posts come from Admin › Content domains (M-110); Hair until another is ready.
  const domains = useResource<{ domains: { id: string; name: string }[] }>("/api/content-domains");
  const openDomains = domains.data?.domains.length ? domains.data.domains : [{ id: "hair", name: "Hair" }];
  const [domainChoice, setDomainChoice] = useState("hair");
  const domainId = openDomains.some(domain => domain.id === domainChoice) ? domainChoice : openDomains[0]!.id;
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [narrationId, setNarrationId] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [collectionName, setCollectionName] = useState("");
  const [newCollection, setNewCollection] = useState<Collection | null>(null);
  const [collectionBusy, setCollectionBusy] = useState(false);
  const [collectionError, setCollectionError] = useState("");
  const [caption, setCaption] = useState("");
  const [privateContext, setPrivateContext] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [place, setPlace] = useState<Place | null>(null);
  const [rights, setRights] = useState(false);
  // Curated accounts (M-020): narration optional, hashtags, photo notes and an original date.
  const curated = account.managed === true;
  const mediaLimit = curated ? 20 : 4;
  const [hashtags, setHashtags] = useState("");
  const [details, setDetails] = useState<Details>(emptyDetails);
  const descriptions = details.mediaDescriptions;
  const setDescriptions = (update: (value: Record<string, string>) => Record<string, string>) => setDetails(current => ({ ...current, mediaDescriptions: update(current.mediaDescriptions) }));
  const changeDetails = (patch: Partial<Details>) => setDetails(current => ({ ...current, ...patch }));
  const [choosingService, setChoosingService] = useState(false);
  const [serviceNote, setServiceNote] = useState(false);
  const [originalDate, setOriginalDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  // Share to Matlao from another app (M-078): the shared files wait in the upload panel.
  const [shared, setShared] = useState<File[] | undefined>(undefined);
  const [sharedNote, setSharedNote] = useState("");
  useEffect(() => {
    const stamp = sharedParam(window.location.search);
    if (!stamp) return;
    window.history.replaceState(null, "", "/studio/");
    if (stamp === "none") { setSharedNote("Matlao takes photos, clips and audio. Share one of those, or choose a file below."); return; }
    void takeSharedFiles(stamp).then(files => {
      if (files.length) { setShared(files); setSharedNote(files.length === 1 ? "Your shared file is ready to upload." : `${files.length} shared files are ready to upload, one after another.`); }
      else setSharedNote("The shared files were no longer available. Share them again, or choose them below.");
    }).catch(() => setSharedNote("The shared files could not be opened. Choose them below."));
  }, []);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const operations = useRef(new Set<AbortController>());
  const [draftVersion, setDraftVersion] = useState(0);
  const [draftState, setDraftState] = useState<"loading" | "saved" | "saving" | "failed" | "conflict">("loading");
  const [draftProblem, setDraftProblem] = useState<"load" | "save" | "">("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [conflictDraft, setConflictDraft] = useState<ServerDraft | null>(null);
  const draftFields = { caption, privateContext, mediaIds, narrationId, narrationVisibility: visibility, collectionId, placeId: place?.id ?? "", details };
  const draftMark = JSON.stringify(draftFields);
  const baseline = useRef<string | null>(null);
  // What the form holds before the member touches it: empty, or their last collection and place.
  const start = useRef<DraftStart>(nothingToStartWith);
  const untouched = useRef(emptyDraftMark);
  const filledIn = useRef(false);
  const loaded = useRef(false);
  const versionRef = useRef(0);
  const generationRef = useRef<string | null>(null);
  const editTicket = useRef(0);
  const markRef = useRef(draftMark);
  const savingRef = useRef(false);
  markRef.current = draftMark;
  useEffect(() => () => {
    for (const operation of operations.current) operation.abort();
    operations.current.clear();
  }, []);
  // Read when an answer arrives, which can be after a file was deleted here.
  const goneRef = useRef<string[]>([]);
  function rememberDraft(saved: ServerDraft | null) {
    const opened = saved ?? { ...start.current, generation: null, version: 0, caption: "", privateContext: "", mediaIds: [], narrationId: null, narrationVisibility: "public" as const, details: null };
    // A copy read before a file was deleted here must not bring it back (M-186).
    const lost = Boolean(opened.narrationId && goneRef.current.includes(opened.narrationId));
    const draft = { ...opened, mediaIds: opened.mediaIds.filter(id => !goneRef.current.includes(id)), ...(lost ? { narrationId: null, details: { ...opened.details, transcript: "" } } : {}) };
    editTicket.current += 1;
    setRights(false);
    setDetails(detailsOf(draft.details));
    setCaption(draft.caption);
    setPrivateContext(draft.privateContext);
    setMediaIds(draft.mediaIds);
    setNarrationId(draft.narrationId ?? "");
    setVisibility(draft.narrationVisibility === "private" ? "private" : "public");
    setCollectionId(draft.collectionId ?? "");
    setPlace(placeOf(draft.place));
    generationRef.current = draft.generation;
    versionRef.current = draft.version;
    setDraftVersion(versionRef.current);
    baseline.current = draftContentMark(draft);
    if (!saved) untouched.current = baseline.current;
  }
  useEffect(() => {
    let cancel = false;
    const epoch = sessionWorkEpoch();
    const controller = new AbortController();
    operations.current.add(controller);
    editTicket.current += 1;
    loaded.current = false;
    setDraftState("loading");
    setDraftProblem("");
    void api<{ draft: ServerDraft | null; start?: DraftStart }>("/api/studio/draft", { signal: controller.signal }).then(result => {
      if (cancel || controller.signal.aborted || epoch !== sessionWorkEpoch()) return;
      const first = !filledIn.current;
      filledIn.current = true;
      start.current = result.start ?? nothingToStartWith;
      const choice = draftLoadChoice(markRef.current, untouched.current, Boolean(result.draft), result.draft ? draftContentMark(result.draft) : untouched.current);
      if (choice === "review-conflict") {
        setConflictDraft(result.draft);
        loaded.current = true;
        setDraftState("conflict");
        return;
      }
      if (choice === "keep-local" && draftAbsenceChoice(markRef.current, untouched.current, Boolean(generationRef.current)) === "review-discarded") {
        setConflictDraft(null);
        loaded.current = true;
        setDraftState("conflict");
        return;
      }
      if (choice === "keep-local") {
        generationRef.current = null;
        versionRef.current = 0;
        setDraftVersion(0);
        baseline.current = untouched.current;
        // Typing that began before this answer stays; only what is still empty is filled in,
        // and only once: a place the member cleared later stays cleared.
        if (first) {
          setCollectionId(current => current || (start.current.collectionId ?? ""));
          setPlace(current => current ?? placeOf(start.current.place));
        }
        loaded.current = true;
        setDraftState("saved");
        return;
      }
      rememberDraft(result.draft);
      loaded.current = true;
      setConflictDraft(null);
      setDraftState("saved");
    }).catch(error => {
      if (cancel || controller.signal.aborted || epoch !== sessionWorkEpoch()) return;
      if (error instanceof Error && error.name === "AbortError") return;
      loaded.current = false;
      setDraftProblem("load");
      setDraftState("failed");
    });
    return () => { cancel = true; controller.abort(); operations.current.delete(controller); };
  }, [account.id, loadAttempt]);
  async function persistDraft(mark = markRef.current) {
    if (status !== "authenticated" || !session || savingRef.current || !loaded.current || draftState === "conflict" || busy) return;
    const ticket = editTicket.current;
    const epoch = sessionWorkEpoch();
    const fields = JSON.parse(mark) as typeof draftFields;
    const controller = new AbortController();
    operations.current.add(controller);
    savingRef.current = true;
    setDraftState("saving");
    setDraftProblem("");
    let followUp = false;
    try {
      const result = await api<{ draft: ServerDraft }>("/api/studio/draft", {
        method: "PUT", csrfToken: session.csrfToken, signal: controller.signal,
        body: {
          expectedGeneration: generationRef.current,
          expectedVersion: versionRef.current,
          caption: fields.caption,
          privateContext: fields.privateContext,
          mediaIds: fields.mediaIds,
          narrationId: fields.narrationId || null,
          narrationVisibility: fields.narrationVisibility,
          collectionId: fields.collectionId || null,
          placeId: fields.placeId || null,
          title: fields.details.title, styleCategory: fields.details.styleCategory || null, stylingCredit: fields.details.stylingCredit,
          transcript: fields.details.transcript, mediaDescriptions: fields.details.mediaDescriptions,
          ...(fields.details.attach ? { attach: fields.details.attach } : {}),
        },
      });
      if (controller.signal.aborted || epoch !== sessionWorkEpoch() || ticket !== editTicket.current) return;
      generationRef.current = result.draft.generation;
      versionRef.current = result.draft.version;
      setDraftVersion(result.draft.version);
      baseline.current = mark;
      setConflictDraft(null);
      if (draftSaveAcknowledged(mark, markRef.current)) setDraftState("saved");
      else followUp = true;
    } catch (error) {
      if (controller.signal.aborted || epoch !== sessionWorkEpoch() || ticket !== editTicket.current) return;
      if (error instanceof ApiError && error.code === "draft_conflict") {
        const details = error.details as { draft?: ServerDraft | null } | undefined;
        setConflictDraft(details?.draft ?? null);
        setDraftState("conflict");
      } else { setDraftProblem("save"); setDraftState("failed"); }
    } finally {
      operations.current.delete(controller);
      savingRef.current = false;
      if (followUp && loaded.current && ticket === editTicket.current && epoch === sessionWorkEpoch()) void persistDraft(markRef.current);
    }
  }
  useEffect(() => {
    if (!loaded.current || status !== "authenticated" || busy || draftState === "conflict" || draftState === "loading") return;
    if (draftMark === baseline.current) return;
    const timer = setTimeout(() => { void persistDraft(draftMark); }, 400);
    return () => clearTimeout(timer);
  }, [draftMark, status, draftState, account.id, busy]);
  // "Recommend this in a post" on a service (M-220) brings it along. It joins the draft once that has opened.
  useEffect(() => {
    if (draftState !== "saved" || !loaded.current) return;
    const address = new URL(window.location.href);
    const service = address.searchParams.get("service");
    if (!service) return;
    address.searchParams.delete("service");
    window.history.replaceState(null, "", address.pathname + address.search);
    if (!curated && /^[0-9a-f-]{36}$/i.test(service)) { setDetails(current => ({ ...current, attach: { offeringId: service, paid: false } })); setServiceNote(true); }
  }, [draftState, curated]);
  async function discardDraft() {
    if (status !== "authenticated" || !session) return;
    const generation = generationRef.current;
    const version = versionRef.current;
    const epoch = sessionWorkEpoch();
    editTicket.current += 1;
    if (!generation || version < 1) {
      startAgain();
      return;
    }
    try {
      await api("/api/studio/draft", { method: "DELETE", csrfToken: session.csrfToken, body: { expectedGeneration: generation, expectedVersion: version } });
      if (epoch !== sessionWorkEpoch()) return;
      startAgain();
    } catch (error) {
      if (epoch !== sessionWorkEpoch()) return;
      if (error instanceof ApiError && error.code === "draft_conflict") {
        const details = error.details as { draft?: ServerDraft | null } | undefined;
        setConflictDraft(details?.draft ?? null);
        setDraftState("conflict");
      } else { setIssue(errorText(error)); setDraftProblem("save"); setDraftState("failed"); }
    }
  }
  const minimum = account.plan === "Ultra" ? 30 : 60;
  // A new upload or recording joins the post by itself (M-174). It waits until the saved draft
  // is open, so it is added to that draft and never mistaken for a change made in another tab.
  const [added, setAdded] = useState<MediaItem[]>([]);
  const [arrivals, setArrivals] = useState<{ item: MediaItem; recorded: boolean }[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [mediaNote, setMediaNote] = useState("");
  // Stays until the member closes it: the next upload must not wipe the news that a file was taken out.
  const [takenOut, setTakenOut] = useState<string[]>([]);
  const [voiceOut, setVoiceOut] = useState(false);
  const [photoActivity, setPhotoActivity] = useState<UploadActivity>("idle");
  const [voiceActivity, setVoiceActivity] = useState<VoiceActivity>("idle");
  // A discarded post takes its unfinished uploads with it: the upload and recording panels start again.
  const [round, setRound] = useState(0);
  const previewUrls = useRef<string[]>([]);
  useEffect(() => () => { for (const url of previewUrls.current) URL.revokeObjectURL(url); }, []);
  function arrived(item: MediaItem, recorded: boolean, file?: File) {
    setAdded(items => [item, ...items.filter(other => other.id !== item.id)]);
    if (file && item.kind === "image") {
      const url = URL.createObjectURL(file);
      previewUrls.current.push(url);
      setPreviews(current => ({ ...current, [item.id]: url }));
    }
    setArrivals(waiting => [...waiting, { item, recorded }]);
    library.reload();
  }
  // A wrong file goes from here, without a visit to the library (M-186).
  const [removing, setRemoving] = useState("");
  const [deletedNote, setDeletedNote] = useState("");
  const narrationRef = useRef(narrationId);
  narrationRef.current = narrationId;
  const pickHeading = useRef<HTMLSpanElement>(null);
  function keepFile(id: string) {
    setRemoving("");
    requestAnimationFrame(() => document.getElementById("st-remove-" + id)?.focus());
  }
  function fileDeleted(item: MediaItem) {
    setRemoving("");
    setMediaIds(ids => ids.filter(id => id !== item.id));
    setArrivals(waiting => waiting.filter(arrival => arrival.item.id !== item.id));
    // Another recording may have been chosen while this one was being deleted.
    if (item.id === narrationRef.current) {
      setNarrationId("");
      // The exact words belonged to that recording and must not be shown with the next one.
      changeDetails({ transcript: "" });
    }
    setAdded(items => items.filter(other => other.id !== item.id));
    goneRef.current = [...goneRef.current, item.id];
    setGone(goneRef.current);
    setMediaNote("");
    setDeletedNote(`${item.fileName || "Your " + mediaNoun(item)} was deleted.`);
    library.reload();
    (item.kind === "audio" ? document.getElementById("studio-step-1") : pickHeading.current)?.focus();
  }
  // Until the library list answers again it still names a file that was just deleted.
  const [gone, setGone] = useState<string[]>([]);
  function startAgain() {
    rememberDraft(null);
    loaded.current = true;
    setDraftState("saved");
    setIssue(""); setMediaNote(""); setDeletedNote(""); setRemoving(""); setTakenOut([]); setVoiceOut(false); setSharedNote(""); setArrivals([]); setShared(undefined);
    setRound(current => current + 1);
  }
  const draftOpen = draftState !== "loading" && draftState !== "conflict";
  useEffect(() => {
    if (!arrivals.length || !draftOpen) return;
    setArrivals([]);
    setMediaNote(""); setDeletedNote("");
    const files = arrivals.filter(({ item }) => item.kind !== "audio").map(({ item }) => item.id);
    if (files.length) {
      const next = addToPost(mediaIds, files, mediaLimit);
      setMediaIds(next);
      if (!files.every(id => next.includes(id))) setMediaNote(`This post already has ${mediaLimit}. Your new file is in your library.`);
    }
    // A recording made here takes the place of the one before it. An uploaded audio file does
    // not push out a recording the member already has on this post.
    const voices = arrivals.filter(({ item }) => item.kind === "audio");
    const recorded = voices.filter(voice => voice.recorded).at(-1);
    const keep = narrationId && (!library.data || narration);
    if (recorded) changeNarration(recorded.item.id);
    else if (voices.length && !keep) changeNarration(voices.at(-1)!.item.id);
  }, [arrivals, draftOpen]);
  // A chosen file that fails its check leaves the post, and the member is told which one.
  const refused = (library.data?.items ?? []).filter(item => item.status === "failed" && (mediaIds.includes(item.id) || item.id === narrationId));
  useEffect(() => {
    if (!refused.length || !draftOpen || busy) return;
    setMediaIds(ids => ids.filter(id => !refused.some(item => item.id === id)));
    if (refused.some(item => item.id === narrationId)) { changeNarration(""); setVoiceOut(true); }
    setTakenOut(names => [...names, ...refused.map(item => item.fileName || "A file")]);
  }, [refused.map(item => item.id).join(), draftOpen, busy]);
  function changeNarration(value: string) {
    // The words belong to one recording and must not be shown with another.
    if (value !== narrationId) changeDetails({ transcript: "" });
    setNarrationId(value);
  }
  function changeVisibility(value: "public" | "private") {
    setVisibility(value);
  }
  const privateAllowed = ["Pro", "Max", "Ultra"].includes(account.plan);
  const available = withNewUploads(library.data?.items ?? [], added).filter(item => isUsableUpload(item.status) && !gone.includes(item.id)).map(item => item.url || !previews[item.id] ? item : { ...item, url: previews[item.id] });
  const visuals = available.filter(item => item.kind !== "audio");
  const narration = available.find(item => item.id === narrationId && item.kind === "audio" && !item.usedAsNarration);
  const knownTooShort = typeof narration?.durationSeconds === "number" && narration.durationSeconds < minimum;
  // While a chosen file is still being checked, ask again so its result shows without a refresh.
  const checking = available.some(item => item.status !== "ready" && (mediaIds.includes(item.id) || item.id === narrationId));
  useEffect(() => {
    if (!checking || status !== "authenticated") return;
    const timer = setInterval(() => { if (!document.hidden) library.reload(); }, 10000);
    return () => clearInterval(timer);
  }, [checking, status, library.reload]);
  const allowanceNote = narrationNote(use, narration?.durationSeconds ?? undefined);
  const options = [...(collections.data?.items ?? [])];
  if (newCollection && !options.some(item => item.id === newCollection.id)) options.push(newCollection);
  // Opened when it holds something, and left alone after that so the member can fold it.
  const [moreOpen, setMoreOpen] = useState(false);
  const moreUsed = Boolean(details.styleCategory || details.stylingCredit) || openDomains.length > 1;
  useEffect(() => { if (moreUsed) setMoreOpen(true); }, [moreUsed]);
  // v10 creation in four steps. Every field stays mounted, so the server draft keeps working
  // exactly as before; only the visible step changes.
  const [step, setStep] = useState(0);
  const [stepProblem, setStepProblem] = useState("");
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const complete = [mediaIds.length > 0, curated || (Boolean(narration) && !knownTooShort && !allowanceNote?.blocked), Boolean(place && rights), false];
  // Files keep uploading while the member goes on to the next step (M-174).
  const passable = [complete[0] || photoActivity === "uploading", complete[1] || voiceActivity === "uploading", complete[2]];
  const uploading = photoActivity === "uploading" || voiceActivity === "uploading" || voiceActivity === "recording";
  const stepMessages = ["Choose at least one photo or clip to continue.", allowanceNote?.blocked ? allowanceNote.text : `Choose a spoken explanation of at least ${minimum} seconds to continue.`, "Choose a place, and confirm you have permission to share, to continue."];
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    document.getElementById("studio-step-" + step)?.focus();
  }, [step]);
  function go(next: number) {
    if (next > step && !passable.slice(0, next).every(Boolean)) { setStepProblem(stepMessages[passable.findIndex(done => !done)] ?? ""); return; }
    setStepProblem(""); moved.current = true; setStep(next); setRemoving("");
  }
  // Nothing chosen means the member's own "My work", which the server makes with a first post.
  const ownWork = ownWorkCollection(options);
  const selectedCollection = collectionId ? options.find(item => item.id === collectionId) : ownWork;
  const collectionLabel = selectedCollection?.name ?? (collectionId ? "Your last collection" : OWN_WORK_COLLECTION);
  const collectionLimited = Boolean(selectedCollection?.visibility && selectedCollection.visibility !== "public");
  const samePlace = Boolean(place && place.id === start.current.place?.id);

  async function addCollection() {
    if (status !== "authenticated" || !collectionName.trim() || collectionBusy) return;
    const operation = new AbortController(); operations.current.add(operation);
    const epoch = sessionWorkEpoch();
    setCollectionBusy(true); setCollectionError("");
    try {
      const result = await api<{ collection: Collection }>("/api/collections", { method: "POST", csrfToken: session!.csrfToken, signal: operation.signal, body: { name: collectionName.trim() } });
      if (operation.signal.aborted || epoch !== sessionWorkEpoch()) return;
      setNewCollection(result.collection); setCollectionId(result.collection.id); setCollectionName(""); collections.reload();
    } catch (error) { if (!operation.signal.aborted && epoch === sessionWorkEpoch()) setCollectionError(errorText(error)); }
    finally { operations.current.delete(operation); setCollectionBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // Pressing Enter in an earlier step moves on instead of publishing unseen.
    if (step !== 3) { go(Math.min(step + 1, 3)); return; }
    if (status !== "authenticated" || busy || !session!.capabilities.publishing) return;
    if (!mediaIds.length || (!curated && !narration) || (narrationId && !narration) || knownTooShort || allowanceNote?.blocked || !place || !rights || uploading) {
      setIssue(uploading ? voiceActivity === "recording" ? "You are still recording. Stop the recording first." : "Your files are still uploading. Submit when they have finished." : curated ? "Choose your media and an approved town or area, then confirm permission." : "Choose your media, a qualifying spoken explanation and an approved town or area, then confirm permission."); return;
    }
    if (details.stylingCredit?.kind === "other" && !details.stylingCredit.name.trim()) { setIssue("Enter a name for the credit or choose No credit."); return; }
    const curatedFields = curated ? {
      hashtags: hashtags.split(/[\s,]+/).map(tag => tag.replace(/^#/, "")).filter(Boolean),
      ...(originalDate ? { publishedAt: new Date(originalDate).toISOString() } : {}),
    } : {};
    // v10 details (M-105), sent for every member.
    const detailFields = {
      mediaDescriptions: Object.fromEntries(Object.entries(descriptions).filter(([id, text]) => mediaIds.includes(id) && text.trim()).map(([id, text]) => [id, text.trim()])),
      ...(details.title.trim() ? { title: details.title.trim() } : {}),
      ...(details.styleCategory ? { styleCategory: details.styleCategory } : {}),
      ...(details.stylingCredit ? { stylingCredit: details.stylingCredit.kind === "self" ? { kind: "self" } : { kind: "other", name: details.stylingCredit.name.trim() } } : {}),
      ...(details.attach && !curated ? { attach: details.attach } : {}),
      ...(narrationId && details.transcript.trim() ? { transcript: details.transcript.trim() } : {}),
    };
    const body = { collectionId: collectionId || null, domainId, placeId: place.id, mediaIds, narrationId: narrationId || null, narrationVisibility: visibility, caption: caption.trim(), privateContext: privateContext.trim(), rightsConfirmed: true, ...curatedFields, ...detailFields };
    const encoded = JSON.stringify(body);
    if (request.current?.payload !== encoded) request.current = { payload: encoded, id: crypto.randomUUID() };
    const operation = new AbortController(); operations.current.add(operation);
    const epoch = sessionWorkEpoch();
    const draftGeneration = generationRef.current;
    const draftRevision = versionRef.current;
    setBusy(true); setIssue("");
    try {
      const result = await api<{ post: Post }>("/api/posts", { method: "POST", csrfToken: session!.csrfToken, signal: operation.signal, body: { ...body, clientRequestId: request.current.id } });
      if (operation.signal.aborted || epoch !== sessionWorkEpoch()) {
        setIssue("Your submission was paused. After signing in, submit again to check the same post.");
        return;
      }
      if (draftGeneration && draftRevision >= 1) {
        // The post exists, so nobody waits for this (M-229). A newer draft in another tab stays in place.
        void api("/api/studio/draft", { method: "DELETE", csrfToken: session!.csrfToken, body: { expectedGeneration: draftGeneration, expectedVersion: draftRevision } }).catch(() => undefined);
      }
      window.dispatchEvent(new Event("matlao:posted"));
      // M-090: the post page offers to send the new post, with an invite, to friends.
      try { sessionStorage.setItem("matlao.just-posted", result.post.id); } catch { /* Private mode: no card. */ }
      markJustPostedForQuestion(result.post.id);
      router.push(postPath(result.post.id));
    } catch (error) {
      if (operation.signal.aborted || epoch !== sessionWorkEpoch()) setIssue("Your submission was paused. After signing in, submit again to check the same post.");
      else {
        // A narration belongs to one post. Refresh so the used recording leaves the list.
        if (error instanceof ApiError && error.code === "narration_already_used") { setNarrationId(""); library.reload(); }
        setIssue(errorText(error));
      }
    } finally { operations.current.delete(operation); setBusy(false); }
  }

  // An inactive Submit always has its reason beside it.
  const needs = [!mediaIds.length && "a photo or clip", !curated && !narrationId && "your voice note", knownTooShort && `a voice note of at least ${minimum} seconds`, !place && "a place", !rights && "your permission to share"].filter(Boolean).join(", ");
  const submitWaits = busy ? "" : voiceActivity === "recording" ? "Stop the recording first." : uploading ? "Your files are still uploading." : needs ? `Still needed: ${needs}.` : "";
  const selectedMedia = mediaIds.map(id => visuals.find(item => item.id === id)).filter((item): item is MediaItem => Boolean(item));
  const draftText = draftState === "loading" ? "Opening your draft…" : draftState === "saving" ? "Saving draft…" : draftState === "failed" ? (draftProblem === "load" ? "Could not open your draft." : "Could not save this draft.") : draftState === "conflict" ? (conflictDraft ? "This draft changed in another tab." : "This draft was discarded in another tab.") : draftVersion > 0 && draftMark === baseline.current ? "Draft saved" : "Not saved yet";
  const draftTone = draftState === "failed" || draftState === "conflict" ? "is-problem" : draftState === "saving" || draftState === "loading" ? "is-busy" : draftVersion > 0 && draftMark === baseline.current ? "is-saved" : "";
  const summary = [
    { label: "Photos and clips", step: 0, value: photoActivity === "uploading" ? "Uploading…" : mediaIds.length ? `${mediaIds.length} chosen` : "None yet", done: complete[0] },
    { label: "Spoken explanation", step: 1, value: voiceActivity === "uploading" ? "Uploading…" : narration ? (narration.fileName || "Recording") + (typeof narration.durationSeconds === "number" ? " · " + Math.round(narration.durationSeconds) + " sec" : "") : curated ? "Optional" : "Missing", done: complete[1] },
    { label: "Collection and place", step: 2, value: place ? `${collectionLabel} · ${place.name}` : "Choose a place", done: complete[2] },
  ];
  const takenOutNote = takenOut.length > 0 && <p className="ct-info st-upload-note" role="alert">{takenOut.join(", ")} couldn’t be used and {takenOut.length === 1 ? "was" : "were"} taken out of this post. Choose or record another.{voiceOut && " If there was no sound in your recording, check your microphone first."} <button className="ct-text-button" type="button" onClick={() => { setTakenOut([]); setVoiceOut(false); }}>Close<span className="ct-sr"> this message</span></button></p>;
  const thumbs = (items: MediaItem[], size: "small" | "large") => <div className={"st-thumbs st-thumbs-" + size} data-count={Math.min(items.length, 4)}>{items.slice(0, 4).map((item, index) => <span key={item.id} className="st-thumb">{item.kind === "image" && item.url ? <img src={item.url} alt="" loading="lazy" /> : <span aria-hidden="true">{item.kind === "video" ? "Video" : "File"}</span>}{index === 3 && items.length > 4 ? <b>+{items.length - 4}</b> : null}</span>)}</div>;

  return <div className="ct-page ct-composer st-page"><header className="ct-heading ct-type-studio st-head"><div><span className="ct-eyebrow">Studio</span><h1>Create a post</h1><p>There’s more to the look. Add your media, tell the story and place it in the world.</p></div><Link className="cc-pill st-head-link" href="/library/">Open your library</Link></header>
    {!session!.capabilities.publishing && <p className="ct-info">Posting is temporarily unavailable. You can still visit your library.</p>}
    <div className="st-layout"><form className="st-main" onSubmit={event => void submit(event)}><fieldset className="ct-form-fields" disabled={status !== "authenticated" || busy || !session!.capabilities.publishing}>
      <nav className="st-steps" aria-label="Publishing steps">{STEPS.map((label, index) => <button key={label} type="button" aria-current={index === step ? "step" : undefined} data-done={complete[index] ? "" : undefined} disabled={index > step && !passable.slice(0, index).every(Boolean)} onClick={() => go(index)}><span aria-hidden="true">{complete[index] ? "✓" : index + 1}</span>{label}{complete[index] ? <span className="ct-sr"> (done)</span> : null}</button>)}</nav>
      <section className="ct-form-section st-card" hidden={step !== 0}><div className="ct-step-heading"><span>01</span><div><h2 id="studio-step-0" tabIndex={-1}>Start with the visual</h2><p>Take or choose photos and clips, up to {mediaLimit}. New ones go on your post by themselves.</p></div></div>
        {sharedNote && <p className="ct-info" role="status">{sharedNote}</p>}
        <UploadPanel key={"files-" + round} onUploaded={(item, file) => arrived(item, false, file)} camera incoming={shared} room={mediaLimit - mediaIds.length} minimumVoice={minimum} onActivity={setPhotoActivity} />
        {mediaNote && <p className="ct-info" role="status">{mediaNote}</p>}
        {step === 0 && takenOutNote}
        {library.loading && !library.data ? <Loading text="Opening your media…" /> : library.error ? <Problem message={library.error} retry={library.reload} /> : <>
          <div className="ct-select-heading st-pick-head"><span ref={pickHeading} tabIndex={-1}>Your photos & clips</span>{visuals.length > 0 && <span className={"st-count" + (mediaIds.length ? " is-on" : "")} role="status">{mediaIds.length} of {mediaLimit} chosen.{mediaIds.length >= mediaLimit ? " Clear one to choose another." : ""}</span>}<button type="button" className="ct-text-button" onClick={library.reload}>Refresh</button></div>
          {!visuals.length ? <p className="ct-muted st-empty">Nothing here yet. Add a photo or video above.</p> : <div className="ct-asset-choices st-tiles">{visuals.map(item => { const order = mediaIds.indexOf(item.id); return <Fragment key={item.id}><div className="st-tile-box"><label className={"ct-asset-choice st-tile" + (order >= 0 ? " selected" : "")}><input type="checkbox" checked={mediaIds.includes(item.id)} disabled={!mediaIds.includes(item.id) && mediaIds.length >= mediaLimit} onChange={event => setMediaIds(ids => event.target.checked ? (ids.length >= mediaLimit ? ids : [...ids, item.id]) : ids.filter(id => id !== item.id))} />{item.kind === "image" && item.url ? <img src={item.url} alt="" loading="lazy" /> : <span className="ct-asset-kind" aria-hidden="true">{item.kind === "video" ? "Video" : "File"}</span>}<span className="st-tile-mark" aria-hidden="true">{order >= 0 ? order + 1 : ""}</span><span className="st-tile-text"><strong>{item.fileName || "Your " + item.kind}</strong><small>{mediaStatus(item.status)}</small></span></label>{!item.usedOnPost && <button type="button" id={"st-remove-" + item.id} className="st-tile-remove" aria-label={"Delete " + (item.fileName || "your " + mediaNoun(item))} aria-expanded={removing === item.id} onClick={() => { setDeletedNote(""); setRemoving(removing === item.id ? "" : item.id); }}><Icon name="trash" size={18} /></button>}</div>
            {removing === item.id && <MediaDeletion item={item} onPost={order >= 0} onDeleted={() => fileDeleted(item)} onKeep={() => keepFile(item.id)} />}</Fragment>; })}</div>}
          {deletedNote && step === 0 && <p className="ct-success-text" role="status">{deletedNote}</p>}
        </>}
        {selectedMedia.length > 0 && <details className="ct-context st-describe" open={Object.keys(descriptions).length > 0}><summary>Describe your photos and clips <span>Optional · helps people using screen readers</span></summary>
          {selectedMedia.map((item, index) => <label className="ct-field st-describe-row" key={item.id}>{item.kind === "image" && item.url ? <img src={item.url} alt="" /> : <span className="st-describe-kind" aria-hidden="true">{item.kind === "video" ? "Video" : "File"}</span>}<span>{item.kind === "video" ? "Clip" : "Photo"} {index + 1} description<textarea rows={2} maxLength={500} value={descriptions[item.id] ?? ""} onChange={event => { const text = event.target.value; setDescriptions(current => ({ ...current, [item.id]: text })); }} placeholder="Describe the shape, texture and details someone would see." /></span></label>)}
        </details>}
      </section>
      <section className="ct-form-section st-card" hidden={step !== 1}><div className="ct-step-heading"><span>02</span><div><h2 id="studio-step-1" tabIndex={-1}>Tell the story</h2><p>{curated ? `Narration is optional for curated accounts. If you add one, it must be at least ${minimum} seconds.` : `Talk for at least ${minimum} seconds, as you would to a friend or a client.`}</p></div></div>
        <VoiceGuide />
        <NarrationRecorder key={"voice-" + round} minimum={minimum} chosenId={narrationId} deletedIds={gone} onUploaded={item => arrived(item, true)} onActivity={setVoiceActivity} />
        <div className="st-or" aria-hidden="true"><span>or</span></div>
        <label className="ct-field">Choose a recording from your library<select value={narrationId} onChange={event => changeNarration(event.target.value)} required={!curated}><option value="">{curated ? "No narration" : "Choose a new audio recording"}</option>{available.filter(item => item.kind === "audio" && !item.usedAsNarration).map(item => <option key={item.id} value={item.id}>{item.fileName || "Spoken explanation"}{typeof item.durationSeconds === "number" ? ` · ${Math.round(item.durationSeconds)} sec` : " · " + mediaStatus(item.status)}</option>)}</select></label>
        {knownTooShort && <p className="ct-error-text" role="alert">This recording is shorter than {minimum} seconds. Choose a longer explanation.</p>}
        {allowanceNote && <p className={allowanceNote.blocked ? "ct-error-text" : "ct-field-note"} role={allowanceNote.blocked ? "alert" : undefined}>{allowanceNote.text} <Link href="/plans/">See plans</Link></p>}
        {articlesSpent(use) && <p className="ct-field-note">Your plan’s AI-written articles for this month are used ({use!.articles.limit}). This post can still go live without one.</p>}
        {narration && !knownTooShort && !allowanceNote?.blocked && <p className="ct-success-text st-ok" role="status">✓ {narration.fileName || "Your recording"} will narrate this post.</p>}
        {narration && (removing === narration.id
          ? <MediaDeletion item={narration} onPost onDeleted={() => fileDeleted(narration)} onKeep={() => keepFile(narration.id)} />
          : <button type="button" id={"st-remove-" + narration.id} className="ct-button ct-button-soft mr-open" onClick={() => { setDeletedNote(""); setRemoving(narration.id); }}><Icon name="trash" size={18} />Delete this recording</button>)}
        {deletedNote && step === 1 && <p className="ct-success-text" role="status">{deletedNote}</p>}
        {step === 1 && narration && !knownTooShort && <TranscriptCheck key={narration.id} recording={narration} isPrivate={visibility === "private"} spent={articlesSpent(use)} value={details.transcript} onChange={transcript => changeDetails({ transcript })} />}
        {curated && <CuratedFields hashtags={hashtags} setHashtags={setHashtags} originalDate={originalDate} setOriginalDate={setOriginalDate} />}
        {(privateAllowed || visibility === "private") && <label className="ct-check st-option"><input type="checkbox" checked={visibility === "private"} disabled={!privateAllowed && visibility !== "private"} onChange={event => changeVisibility(event.target.checked ? "private" : "public")} /><span>Keep playback private<small>{privateAllowed ? "The recording can still inform the article on your post." : "This plan cannot publish private narration. Turn this off to use public playback."}</small></span></label>}
        {visibility === "private" && !privateAllowed && <p className="ct-error-text" role="status">This draft keeps the recording private. It will not be changed to public unless you turn private playback off.</p>}
        <details className="ct-context"><summary>Add more context <span>Optional · private</span></summary><p>Share details that will help explain this post. These notes are not displayed publicly.</p><RichText label="More context" value={privateContext} onChange={setPrivateContext} /></details>
        <p className="ct-field-note st-fine">Each recording belongs to one post only and cannot be downloaded. A public recording can be played as soon as your post is live, and its transcript follows. Your recording will be checked before the post becomes public.</p>
      </section>
      <section className="ct-form-section st-card" hidden={step !== 2}><div className="ct-step-heading"><span>03</span><div><h2 id="studio-step-2" tabIndex={-1}>Give it a place</h2><p>Check where this look was done and confirm you may share it. The rest is optional.</p></div></div>
        <div className="st-group"><h3 className="st-group-title">Place</h3><PlacePicker value={place} onChange={setPlace} allowProvisional />{samePlace && <p className="ct-field-note">Filled in from your last post. Change it if this one is from somewhere else.</p>}</div>
        <div className="st-group"><h3 className="st-group-title">Collection</h3>
          <label className="ct-field">Collection<select value={selectedCollection?.id ?? collectionId} onChange={event => setCollectionId(event.target.value)}>{!ownWork && <option value="">{OWN_WORK_COLLECTION} (made for you)</option>}{collectionId && !selectedCollection && <option value={collectionId}>{collectionLabel}</option>}{options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          {collectionLimited && <p className="ct-field-note">This collection is not public, but a new post in it is: everyone will be able to see this post.</p>}
          {collections.error && <Problem message={collections.error} retry={collections.reload} />}
          <details className="ct-context"><summary>Create a collection</summary><div className="ct-inline-form"><label className="ct-field">Collection name<input value={collectionName} onChange={event => setCollectionName(event.target.value)} maxLength={80} /></label><button className="ct-button ct-button-soft" type="button" disabled={collectionBusy || !collectionName.trim()} onClick={() => void addCollection()}>{collectionBusy ? "Creating…" : "Add collection"}</button></div>{collectionError && <p className="ct-error-text" role="alert">{collectionError}<PlanHint message={collectionError} /></p>}</details>
        </div>
        <div className="st-group"><h3 className="st-group-title">About this look</h3>
          <label className="ct-field">Post title <span className="ct-optional">Optional</span><input value={details.title} maxLength={100} onChange={event => changeDetails({ title: event.target.value })} placeholder="e.g. Shoulder-length copper twists" /></label>
        <label className="ct-field">Caption <span className="ct-optional">Optional</span><textarea rows={3} maxLength={5000} value={caption} onChange={event => setCaption(event.target.value)} placeholder="Tell people about this look. Add any #tags you use." /></label>
          <details className="ct-context" open={moreOpen} onToggle={event => setMoreOpen(event.currentTarget.open)}><summary>Style, content domain and credit <span>Optional</span></summary>
          <div className="st-pair">
            <label className="ct-field">Style category <span className="ct-optional">Optional</span><select value={details.styleCategory} onChange={event => changeDetails({ styleCategory: event.target.value })}><option value="">Choose a category</option>{styleCategories.map(item => <option key={item}>{item}</option>)}</select></label>
            <label className="ct-field">Content domain<select value={domainId} disabled={openDomains.length < 2} aria-describedby={openDomains.length < 2 ? "st-domain-note" : undefined} onChange={event => setDomainChoice(event.target.value)}>{openDomains.map(domain => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select>{openDomains.length < 2 && <small id="st-domain-note" className="ct-field-note">{openDomains[0]!.name} is the only domain open for now.</small>}</label>
          </div>
          <label className="ct-field">Credit <span className="ct-optional">Optional · public</span><select value={details.stylingCredit?.kind ?? ""} onChange={event => { const kind = event.target.value; changeDetails({ stylingCredit: kind === "self" ? { kind: "self" } : kind === "other" ? { kind: "other", name: "" } : null }); }}><option value="">No credit</option><option value="self">{account.displayName} (this account)</option><option value="other">Someone else</option></select></label>
          {details.stylingCredit?.kind === "other" && <label className="ct-field">Name to credit<input value={details.stylingCredit.name} maxLength={100} aria-required="true" autoComplete="off" onChange={event => changeDetails({ stylingCredit: { kind: "other", name: event.target.value } })} /><small className="ct-field-note">Use the name they agree to share. The post will still say “Posted by {account.displayName}”.</small></label>}
          </details>
        </div>
        {!curated && draftState !== "loading" && <div className="st-group"><h3 className="st-group-title">Product or service <span className="ct-optional">Optional</span></h3>
          {details.attach || choosingService ? <ServicePicker value={details.attach ?? null} onChange={attach => { setChoosingService(true); setDetails(({ attach: _, ...rest }) => attach ? { ...rest, attach } : rest); }} />
            : <><p className="ct-field-note">Show your own, or recommend somebody else’s service. It sits under your post, with their name on it.</p><button type="button" className="ct-button ct-button-soft" onClick={() => setChoosingService(true)}>Add a product or service</button></>}
        </div>}
        <label className="ct-check st-option"><input type="checkbox" checked={rights} onChange={event => setRights(event.target.checked)} required /><span>I have permission to share this media and recording, including permission from people who appear in them.</span></label>
      </section>
      <section className="ct-form-section ct-submit-section st-card" hidden={step !== 3}><div className="ct-step-heading"><span>04</span><div><h2 id="studio-step-3" tabIndex={-1}>Review your post</h2><p>Check everything before it goes live. You can go back to any step.</p></div></div>
        {selectedMedia.length > 0 && thumbs(selectedMedia, "large")}
        <dl className="ct-review-summary st-review">
          <div><dt>Photos and clips</dt><dd>{mediaIds.length ? mediaIds.length + " selected" : "None yet"}</dd><dd className="st-edit"><button type="button" className="ct-text-button" onClick={() => go(0)}>Edit<span className="ct-sr"> photos and clips</span></button></dd></div>
          <div><dt>Spoken explanation</dt><dd>{narration ? (narration.fileName || "Recording") + (typeof narration.durationSeconds === "number" ? " · " + Math.round(narration.durationSeconds) + " sec" : "") + (visibility === "private" ? " · private playback" : " · public, with transcript") : curated ? "None (optional for curated accounts)" : "Missing"}</dd><dd className="st-edit"><button type="button" className="ct-text-button" onClick={() => go(1)}>Edit<span className="ct-sr"> spoken explanation</span></button></dd></div>
          {details.title.trim() && <div><dt>Title</dt><dd>{details.title.trim()}</dd><dd className="st-edit"><button type="button" className="ct-text-button" onClick={() => go(2)}>Edit<span className="ct-sr"> title</span></button></dd></div>}
          <div><dt>Caption</dt><dd>{caption.trim() || "No caption"}</dd><dd className="st-edit"><button type="button" className="ct-text-button" onClick={() => go(2)}>Edit<span className="ct-sr"> caption</span></button></dd></div>
          <div><dt>Collection</dt><dd>{collectionLabel}{collectionLimited ? " · not public, but this post will be" : ""}</dd><dd className="st-edit"><button type="button" className="ct-text-button" onClick={() => go(2)}>Edit<span className="ct-sr"> collection</span></button></dd></div>
          <div><dt>Post location</dt><dd>{place ? [place.name, place.parentName].filter(Boolean).join(", ") : "Missing"}</dd><dd className="st-edit"><button type="button" className="ct-text-button" onClick={() => go(2)}>Edit<span className="ct-sr"> post location</span></button></dd></div>
          {details.styleCategory && <div><dt>Style</dt><dd>{details.styleCategory}</dd><dd className="st-edit"><button type="button" className="ct-text-button" onClick={() => go(2)}>Edit<span className="ct-sr"> style</span></button></dd></div>}
          {details.stylingCredit && <div><dt>Credit</dt><dd>{details.stylingCredit.kind === "self" ? account.displayName : details.stylingCredit.name.trim() || "Name missing"}</dd><dd className="st-edit"><button type="button" className="ct-text-button" onClick={() => go(2)}>Edit<span className="ct-sr"> credit</span></button></dd></div>}
          {details.attach && !curated && <div><dt>Product or service</dt><dd>{details.attach.paid ? "Added · paid partnership" : "Added"}</dd><dd className="st-edit"><button type="button" className="ct-text-button" onClick={() => go(2)}>Edit<span className="ct-sr"> product or service</span></button></dd></div>}
          <div><dt>Posted by</dt><dd>{account.displayName}</dd></div>
          <div><dt>Sharing permission</dt><dd>{rights ? "Confirmed by you" : "Missing"}</dd></div>
        </dl>
        {draftState === "failed" && <button className="ct-text-button" type="button" onClick={() => { if (draftProblem === "load") setLoadAttempt(attempt => attempt + 1); else void persistDraft(); }}>{draftProblem === "load" ? "Try opening again" : "Try saving again"}</button>}{draftState === "conflict" && <div className="ct-actions"><button className="ct-button" type="button" onClick={() => { rememberDraft(conflictDraft); setConflictDraft(null); loaded.current = true; setDraftState("saved"); }}>Use the saved draft</button><button className="ct-button ct-button-soft" type="button" onClick={() => { generationRef.current = conflictDraft?.generation ?? null; versionRef.current = conflictDraft?.version ?? 0; setDraftVersion(versionRef.current); setConflictDraft(null); baseline.current = null; loaded.current = true; setDraftState("saved"); }}>Keep this tab</button></div>}
        {issue && <Problem message={issue} />}
        <div className="st-fine-block"><p className="ct-field-note">Posts must follow the <a href="/rules/" target="_blank" rel="noopener">community rules<span className="sf-sr"> (opens in a new tab, so your draft stays open)</span></a>: only your own or permitted media, no misleading AI images and no unsafe hair or beauty claims.</p><p className="ct-field-note">Your post goes live as soon as its media checks pass. Its article is written in the background from your narration, and we let you know when it is ready to check.</p><p className="ct-field-note">Uploaded files stay in your library. Caption, private notes, selected files, collection and place are saved to this account. Permission is asked again after you reload. Discarding a draft does not delete library files. <button className="ct-text-button st-discard" type="button" onClick={() => void discardDraft()}>Discard draft</button></p></div>
      </section>
      {step === 0 && serviceNote && details.attach && <p className="ct-info st-upload-note" role="status">The service you chose is added to this post. Start with your photo; you can change it in step 3.</p>}
      {step !== 0 && takenOutNote}
      {step !== 0 && mediaNote && <p className="ct-info st-upload-note" role="status">{mediaNote}</p>}
      {step !== 0 && photoActivity !== "idle" && <p className="ct-info st-upload-note" role="status">{photoActivity === "uploading" ? "Your photos and clips are still uploading. You can carry on." : <>A photo or clip has not finished uploading. <button className="ct-text-button" type="button" onClick={() => go(0)}>Go back to it</button></>}</p>}
      {step !== 1 && voiceActivity !== "idle" && <p className="ct-info st-upload-note" role="status">{voiceActivity === "uploading" ? "Your recording is still uploading. You can carry on." : <>{voiceActivity === "recording" ? "You are still recording." : "Your latest recording has not been added to this post."} <button className="ct-text-button" type="button" onClick={() => { setStepProblem(""); moved.current = true; setStep(1); }}>Go back to it</button></>}</p>}
      {stepProblem && <p className="ct-error-text st-problem" role="alert">{stepProblem}<PlanHint message={stepProblem} /></p>}
      {step === 3 && submitWaits && <p id="st-needs" className="ct-field-note st-needs" role="status">{submitWaits}</p>}
      <div className="ct-actions ct-step-actions st-bar">
        {step > 0 ? <button className="ct-button ct-button-soft" type="button" onClick={() => go(step - 1)}>Back</button> : <span />}
        <span className={"st-draft " + draftTone} role="status">{draftText}</span>
        {/* Separate keys: React must not turn the clicked Continue button into Submit mid-click, or the form would publish. */}
        {step < 3 ? <button key="continue" className="ct-button" type="button" onClick={() => go(step + 1)}>Continue</button> : <button key="submit" className="ct-button st-submit" type="submit" aria-describedby={submitWaits ? "st-needs" : undefined} disabled={busy || Boolean(submitWaits)}>{busy ? "Submitting your post…" : voiceActivity === "recording" ? "Still recording…" : uploading ? "Waiting for your files…" : "Submit post"}</button>}
      </div>
    </fieldset></form>
    <aside className="st-aside" aria-label="Your post so far">
      <h2>Your post</h2>
      {selectedMedia.length ? thumbs(selectedMedia, "small") : <div className="st-thumbs st-thumbs-small st-thumbs-empty"><span>Your photos appear here</span></div>}
      <ul className="st-check">{summary.map(row => <li key={row.label} data-done={row.done ? "" : undefined}><span aria-hidden="true">{row.done ? "✓" : row.step + 1}</span><span><strong>{row.label}</strong><small>{row.value}</small></span></li>)}</ul>
      {caption.trim() && <p className="st-aside-caption">“{caption.trim()}”</p>}
      <p className="st-aside-note">Your draft is saved to your account as you go.</p>
    </aside></div>
  </div>;
}

const launchCountries = ["GH", "NG", "KE", "ZA", "US"];
/** Names people there know, shown as examples in the empty field. */
const placeExamples: Record<string, { area: string; city: string }> = {
  GH: { area: "For example Osu, East Legon or Adum", city: "For example Accra or Kumasi" },
  NG: { area: "For example Yaba, Lekki or Wuse", city: "For example Lagos or Abuja" },
  KE: { area: "For example Westlands, Kilimani or Nyali", city: "For example Nairobi or Mombasa" },
  ZA: { area: "For example Sandton, Khayelitsha or Umlazi", city: "For example Johannesburg or Durban" },
};
/** Where the pin map opens when the device position is unknown. */
const countryViews: Record<string, { center: MapPoint; zoom: number }> = {
  GH: { center: { latitude: 5.6037, longitude: -0.187 }, zoom: 11 },
  NG: { center: { latitude: 6.5244, longitude: 3.3792 }, zoom: 11 },
  KE: { center: { latitude: -1.2833, longitude: 36.8167 }, zoom: 11 },
  ZA: { center: { latitude: -26.2023, longitude: 28.0436 }, zoom: 10 },
  US: { center: { latitude: 39.8, longitude: -98.6 }, zoom: 3 },
};

type LocationCheck =
  | { state: "idle" | "checking" }
  | { state: "message"; text: string }
  | { state: "found"; device: MapPoint; items: Place[] };

function locationIssue(code: number) {
  if (code === 1) return "Location access is off for Matlao. Turn it on in your browser settings, or choose your place below.";
  if (code === 3) return "Finding your location took too long. Try again, or choose your place below.";
  return "Your location could not be found right now. Choose your place below.";
}

function distanceText(meters?: number) {
  if (meters === undefined) return "";
  return meters < 1000 ? `${Math.max(50, Math.round(meters / 50) * 50)} m away` : `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km away`;
}

/**
 * Town, neighbourhood or area (M-088). Search ignores case, accents and spacing and knows
 * aliases. When a place is missing, Studio adds it as a provisional place the member can post
 * with straight away; staff confirm it later. Products and services (allowProvisional false)
 * still need an approved place.
 */
export function PlacePicker({ value, onChange, allowProvisional = false }: { value: Place | null; onChange(value: Place | null): void; allowProvisional?: boolean }) {
  const { session, status } = useSession();
  // Until a country is chosen here, the one the member lives in.
  const [chosen, setCountry] = useState<string | null>(null);
  const country = chosen ?? session?.account.country ?? "GH";
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [requestedName, setRequestedName] = useState("");
  const [parentName, setParentName] = useState("");
  const [matches, setMatches] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [issue, setIssue] = useState("");
  const [check, setCheck] = useState<LocationCheck>({ state: "idle" });
  const [pin, setPin] = useState<MapPoint | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [device, setDevice] = useState<MapPoint | null>(null);
  const operation = useRef<AbortController | null>(null);
  const locating = useRef(0);
  useEffect(() => () => { operation.current?.abort(); locating.current++; }, []);
  useEffect(() => {
    if (!value) return;
    setCountry(value.countryCode);
    setQuery(value.name);
  }, [value]);
  useEffect(() => { const timer = setTimeout(() => setSearch(query.trim()), 250); return () => clearTimeout(timer); }, [query]);
  const places = useResource<PlaceSearch>(search.length >= 2 && !value ? "/api/places?q=" + encodeURIComponent(search) + "&countryCode=" + country : null);
  const items = places.data?.items ?? [];
  const broad = places.data?.broad ?? [];
  const suggestions = places.data?.suggestions ?? [];
  const nothing = search.length >= 2 && !places.loading && !places.error && !items.length;
  const countryName = regionNames.of(country) || country;
  function choose(place: Place) { onChange(place); setCountry(place.countryCode); setQuery(place.name); setAdding(false); setMatches([]); setIssue(""); setCheck({ state: "idle" }); }
  function openAdd() { setAdding(true); setRequestedName(current => current || query.trim()); setMatches([]); setNote(""); setIssue(""); }
  /**
   * v10 "Use my location": ask the device once, then offer the nearest places in our catalogue
   * to confirm. The position goes to the server only to find those places and is not stored.
   */
  function locate() {
    const current = ++locating.current;
    const update = (next: LocationCheck) => { if (current === locating.current) setCheck(next); };
    if (typeof window === "undefined" || !window.isSecureContext || !navigator.geolocation) {
      update({ state: "message", text: "Location is not available in this browser. Choose your place below." });
      return;
    }
    if (status !== "authenticated") return;
    setCheck({ state: "checking" });
    navigator.geolocation.getCurrentPosition(async position => {
      const point = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      try {
        const result = await api<{ items: Place[]; countryCode: string | null }>("/api/places/nearby", { method: "POST", csrfToken: session!.csrfToken, body: point });
        if (current !== locating.current) return;
        setDevice(point);
        if (result.countryCode) setCountry(result.countryCode);
        if (result.items.length) update({ state: "found", device: point, items: result.items });
        else {
          update({ state: "message", text: "We don’t have a place near you yet. Add it below; we’ve put a pin where you are, and you can move it." });
          setPin(point); setPinOpen(true); openAdd();
        }
      } catch (error) { update({ state: "message", text: errorText(error) }); }
    }, error => update({ state: "message", text: locationIssue(error.code) }), { enableHighAccuracy: true, maximumAge: 60000, timeout: 10000 });
  }
  async function requestPlace(confirmNew = false) {
    if (status !== "authenticated" || busy || !requestedName.trim() || !parentName.trim()) return;
    const attempt = new AbortController(); operation.current = attempt;
    const epoch = sessionWorkEpoch();
    setBusy(true); setIssue(""); setNote("");
    try {
      const result = await api<{ place: Place | null; matches: Place[] }>("/api/place-requests", { method: "POST", csrfToken: session!.csrfToken, signal: attempt.signal, body: { name: requestedName.trim(), parentName: parentName.trim(), countryCode: country, ...(pin ? { pin } : {}), ...(confirmNew ? { confirmNew: true } : {}) } });
      if (attempt.signal.aborted || epoch !== sessionWorkEpoch()) return;
      if (result.matches.length) { setMatches(result.matches); return; }
      setMatches([]);
      if (allowProvisional && result.place) {
        onChange(result.place); setQuery(result.place.name); setAdding(false); setPin(null); setPinOpen(false);
        setNote("Added. You can post with this place now; our team will confirm it.");
      } else setNote("Sent for review. You can choose it here once it is approved.");
    } catch (error) { if (!attempt.signal.aborted && epoch === sessionWorkEpoch()) setIssue(errorText(error)); }
    finally { if (operation.current === attempt) { setBusy(false); operation.current = null; } }
  }
  const results = places.loading ? <Loading text="Finding places…" />
    : places.error ? <Problem message={places.error} retry={places.reload} />
    : <>
      {broad.length > 0 && <p className="ct-field-note">{broad[0].name} is a whole {broad[0].parentName ? "city" : "region or country"}. {items.length ? "Choose an area within it:" : "Type the neighbourhood or area within it."}</p>}
      {items.length > 0 && <ul className="ct-place-results" aria-label="Matching places">{items.map(place => <li key={place.id}><button type="button" onClick={() => choose(place)}><strong>{place.name}</strong><span>{[place.parentName, place.regionName !== place.parentName ? place.regionName : null].filter(Boolean).join(" · ")}</span></button></li>)}</ul>}
      {nothing && suggestions.length > 0 && <div className="ct-place-suggest"><p className="ct-field-note">No exact match. Did you mean:</p><ul className="ct-place-results" aria-label="Similar places">{suggestions.map(place => <li key={place.id}><button type="button" onClick={() => choose(place)}><strong>{place.name}</strong><span>{[place.parentName, place.regionName !== place.parentName ? place.regionName : null].filter(Boolean).join(" · ")}</span></button></li>)}</ul></div>}
      {nothing && !suggestions.length && !broad.length && <p className="ct-muted">We don’t have “{search}” in {countryName} yet. Check the spelling, or add it below.</p>}
    </>;
  return <div className="ct-place-picker"><label className="ct-field">Country<select value={country} onChange={event => { setCountry(event.target.value); onChange(null); setNote(""); setMatches([]); }}><optgroup label="Launch countries">{launchCountries.map(code => <option key={code} value={code}>{regionNames.of(code) || code}</option>)}</optgroup><optgroup label="All countries">{countries.filter(item => !launchCountries.includes(item.code)).map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</optgroup></select></label>
    {!value && <div className="ct-location-assist">
      <button type="button" className="ct-button ct-button-soft" disabled={check.state === "checking" || status !== "authenticated"} onClick={locate}>{check.state === "checking" ? "Finding places near you…" : "Use my location"}</button>
      <div role="status" aria-live="polite">{check.state === "message" && <p className="ct-field-note">{check.text}</p>}</div>
      {check.state === "found" && <div className="ct-location-found">
        <p className="ct-field-note">Places near you. Choose the one this post is about. Your exact location is not saved.</p>
        <LocationMap label="Map of places near you" center={check.device} zoom={14} device={check.device} places={check.items.filter(place => place.latitude !== undefined && place.longitude !== undefined).map(place => ({ id: place.id, name: place.name, latitude: place.latitude!, longitude: place.longitude! }))} onChoosePlace={id => { const place = check.items.find(item => item.id === id); if (place) choose(place); }} />
        <ul className="ct-place-results" aria-label="Places near you">{check.items.map(place => <li key={place.id}><button type="button" onClick={() => choose(place)}><strong>{place.name}</strong><span>{[place.parentName, distanceText(place.distanceMeters)].filter(Boolean).join(" · ")}</span></button></li>)}</ul>
        <button type="button" className="ct-text-button" onClick={() => { locating.current++; setCheck({ state: "idle" }); }}>Enter it myself</button>
      </div>}
    </div>}
    <label className="ct-field">Town, neighbourhood or area<input type="search" value={query} placeholder={placeExamples[country]?.area ?? ""} autoComplete="off" onChange={event => { setQuery(event.target.value); setRequestedName(event.target.value); onChange(null); setNote(""); }} /></label>
    {value ? <div className="ct-selected-place"><strong>{value.name}</strong><span>{[value.parentName, regionNames.of(value.countryCode)].filter(Boolean).join(" · ")}</span>{value.provisional && <span className="ct-place-pending">New place · waiting for our team to confirm. Your post can go out now.</span>}<button type="button" className="ct-text-button" onClick={() => { onChange(null); setNote(""); }}>Change</button></div> : search.length >= 2 && results}
    {note && <p className="ct-info" role="status">{note}</p>}
    {!value && (adding || nothing
      ? <section className="ct-place-add" aria-label="Add your place">
        <h3 className="ct-small-heading">Can’t find your place?</h3>
        <p className="ct-field-note">{allowProvisional ? "Add the town, neighbourhood or area. You can post with it straight away while our team confirms it." : "Ask us to add the town, neighbourhood or area. You can choose it once it is approved."} A country, region or large city on its own is not specific enough.</p>
        <label className="ct-field">Place name<input value={requestedName} maxLength={100} onChange={event => { setRequestedName(event.target.value); setMatches([]); }} /></label>
        <label className="ct-field">Nearby city, district or region<input value={parentName} maxLength={100} placeholder={placeExamples[country]?.city ?? ""} onChange={event => { setParentName(event.target.value); setMatches([]); }} /></label>
        <div className="ct-place-pin">
          {pinOpen
            ? <>
              <p className="ct-field-note">{pin ? "Drag the pin, or tap the map, to mark roughly where it is." : "Tap the map where the place is."} This helps our team confirm it. Optional.</p>
              <LocationMap label="Map to mark the new place" center={pin ?? device ?? countryViews[country]?.center ?? { latitude: 0, longitude: 0 }} zoom={pin || device ? 15 : countryViews[country]?.zoom ?? 2} device={device} pin={pin} onPin={setPin} />
              <button type="button" className="ct-text-button" onClick={() => { setPin(null); setPinOpen(false); }}>{pin ? "Remove the pin" : "Close the map"}</button>
            </>
            : <button type="button" className="ct-text-button" onClick={() => { setPinOpen(true); if (device) setPin(current => current ?? device); }}>Mark it on a map (optional)</button>}
        </div>
        {matches.length > 0 && <div className="ct-place-suggest"><p className="ct-field-note">We already have {matches.length === 1 ? "this place" : "these places"}. Is yours one of them?</p><ul className="ct-place-results" aria-label="Places we already have">{matches.map(place => <li key={place.id}><button type="button" onClick={() => choose(place)}><strong>{place.name}</strong><span>{[place.parentName, place.regionName !== place.parentName ? place.regionName : null].filter(Boolean).join(" · ")}</span></button></li>)}</ul><button type="button" className="ct-text-button" disabled={busy} onClick={() => void requestPlace(true)}>No, mine is a different place</button></div>}
        {!matches.length && <button type="button" className="ct-button ct-button-soft" disabled={busy || status !== "authenticated" || !requestedName.trim() || !parentName.trim()} onClick={() => void requestPlace()}>{busy ? "Adding…" : allowProvisional ? "Add this place" : "Request place addition"}</button>}
        {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
      </section>
      : <button type="button" className="ct-text-button ct-place-add-open" onClick={openAdd}>Can’t find your place?</button>)}
  </div>;
}


function localInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Extra fields for a staff member posting as a curated account (M-020, M-022). */
function CuratedFields(props: {
  hashtags: string; setHashtags: (value: string) => void;
  originalDate: string; setOriginalDate: (value: string) => void;
}) {
  const now = new Date();
  const oldest = new Date(now);
  oldest.setMonth(oldest.getMonth() - 10);
  return <div className="ct-curated-fields">
    <label className="ct-field">Hashtags<input value={props.hashtags} onChange={event => props.setHashtags(event.target.value)} placeholder="#braids #accra" maxLength={1300} /><small className="ct-field-note">Separate with spaces or commas. Up to 30.</small></label>
        <label className="ct-field">Original date and time<input type="datetime-local" value={props.originalDate} min={localInput(oldest)} max={localInput(now)} onChange={event => props.setOriginalDate(event.target.value)} /><small className="ct-field-note">Any time in the last 10 months, including now. Leave empty to use the time it is published.</small></label>
  </div>;
}
