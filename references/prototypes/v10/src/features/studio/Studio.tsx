"use client";

import { useEffect, useRef, useState } from "react";
import {
  DraftConflict,
  DraftAssetUnavailable,
  freshDraft,
  readDraft,
  writeDraft,
  type Draft,
} from "./draft-store";
import { addReadyDraftToFeed } from "../local-posts/post-store";
import { inspectVisualMedia } from "./inspect-media";
import { hasRequiredDuration, measureNarration, timeLabel } from "./narration";
import { atLeast, hasFineLocality, narrationMinimum } from "../matlao/policy";
import { addLibraryItem, addLibraryItems } from "./library-store";
import {
  narrationConsentKey,
  readNarrationHistory,
  type NarrationHistory,
} from "./narration-reuse";
import LibraryPicker from "./LibraryPicker";
import RichText from "./RichText";
import { listFineAreas, resolvePlace } from "./places";
import { profileCategories } from "../listings/storage";
import { accountUrl, getActorPlan, getActorId } from "../account/actor";
import AccountPortrait from "../account/AccountPortrait";
import Link from "next/link";
import Icon from "@/components/Icon";
import { useActor } from "../account/useActor";
import { monthlyVideoUses } from "./quota";
import CameraCapture from "./CameraCapture";
import StylingCreditField from "./StylingCreditField";
import UseMyLocation from "./UseMyLocation";
import { creditError, creditName, validStylingCredit } from "./styling-credit";
import "./studio.css";

const steps = ["Media", "Narration", "Details", "Review"] as const;
const countries =
  "AF AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW".split(
    " ",
  );
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const regions = countries
  .map((code) => ({ code, name: regionNames.of(code) || code }))
  .sort((first, second) => first.name.localeCompare(second.name, "en"));

function useObjectURL(blob: Blob | null) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = blob ? URL.createObjectURL(blob) : "";
    setUrl(next);
    return () => {
      if (next) URL.revokeObjectURL(next);
    };
  }, [blob]);
  return url;
}

function MediaIcon() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="9" cy="9" r="1.5" />
      <path d="m4 17 4.5-4.5 3.2 3 3.5-4L20 17" />
    </svg>
  );
}

function requirements(draft: Draft, narrationAllowed: boolean) {
  return [
    Boolean(draft.media),
    Boolean(
      draft.narration &&
        narrationAllowed &&
        hasRequiredDuration(draft.seconds, draft.plan),
    ),
    Boolean(
      draft.collection &&
        draft.collections.includes(draft.collection) &&
        hasFineLocality(draft.country, draft.locality, draft.localityParent) &&
        validStylingCredit(draft.stylingCredit) &&
        draft.rights,
    ),
  ];
}

type DeviceStatus = "opening" | "saved" | "saving" | "error" | "conflict";
const deviceLabel: Record<DeviceStatus, string> = {
  opening: "Opening draft…",
  saved: "Device storage ready",
  saving: "Saving on this device…",
  error: "Changes in memory only",
  conflict: "Another tab changed this draft",
};

export default function Studio() {
  const actor = useActor();
  const [draft, setDraft] = useState<Draft>(freshDraft);
  const latest = useRef(draft);
  const stored = useRef({ draft, revision: 0 });
  const saves = useRef(Promise.resolve());
  const mounted = useRef(false);
  const [device, setDevice] = useState<DeviceStatus>("opening");
  const [initialized, setInitialized] = useState(false);
  const [problem, setProblem] = useState("");
  const [newCollection, setNewCollection] = useState("");
  const [addingCollection, setAddingCollection] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [addingPost, setAddingPost] = useState(false);
  const [capturing, setCapturing] = useState<
    "idle" | "request" | "record" | "checking"
  >("idle");
  const recorder = useRef<MediaRecorder | null>(null);
  const clockStart = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  const [canRecord, setCanRecord] = useState(false);
  const pane = useRef<HTMLHeadingElement>(null);
  const shouldFocus = useRef(false);
  const photo = useObjectURL(draft.media);
  const audio = useObjectURL(draft.narration);
  const busy = addingPost || cameraActive || inspecting || capturing !== "idle";
  const [reuse, setReuse] = useState<{
    id: string;
    actorId: string;
    history: NarrationHistory;
  }>();
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const selectedId = draft.narrationId;
  const actorId = actor.id;
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const settle = (history: NarrationHistory) => {
      if (active) setReuse({ id: selectedId, actorId, history });
    };
    readNarrationHistory(selectedId, actorId).then(settle, () =>
      settle("unknown"),
    );
    return () => {
      active = false;
    };
  }, [selectedId, actorId, historyRefresh]);
  const history = draft.narrationMarkedPrivate
    ? "private"
    : !selectedId
      ? "clear"
      : reuse?.id === selectedId && reuse.actorId === actorId
        ? reuse.history
        : "checking";
  const needsPublicConsent =
    !draft.privateNarration && (history === "private" || history === "unknown");
  const consentKey = narrationConsentKey(selectedId);
  const narrationAllowed = draft.privateNarration
    ? atLeast(actor.plan, "Pro")
    : history !== "checking" &&
      (!needsPublicConsent || draft.publicNarrationConsentFor === consentKey);
  const complete = requirements(draft, narrationAllowed);
  const minimum = timeLabel(narrationMinimum(draft.plan));
  const areas = listFineAreas(draft.country);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    setCanRecord(
      typeof navigator.mediaDevices?.getUserMedia === "function" &&
        typeof MediaRecorder !== "undefined",
    );
    readDraft()
      .then((result) => {
        if (!active) return;
        stored.current = result;
        const current = { ...result.draft, plan: getActorPlan() };
        latest.current = current;
        setDraft(current);
        setDevice("saved");
      })
      .catch(() => {
        if (active) setDevice("error");
      })
      .finally(() => {
        if (active) setInitialized(true);
      });
    return () => {
      active = false;
      mounted.current = false;
      const current = recorder.current;
      if (current) {
        current.onstop = null;
        current.ondataavailable = null;
        if (current.state !== "inactive") current.stop();
        current.stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (capturing !== "record") return;
    const timer = window.setInterval(
      () => setElapsed((Date.now() - clockStart.current) / 1000),
      250,
    );
    return () => window.clearInterval(timer);
  }, [capturing]);

  useEffect(() => {
    if (shouldFocus.current) {
      pane.current?.focus();
      shouldFocus.current = false;
    }
  }, [draft.step, draft.ready]);

  function persist(next: Draft) {
    setDevice("saving");
    saves.current = saves.current
      .then(async () => {
        const revision = await writeDraft(next, stored.current);
        stored.current = { draft: next, revision };
        if (mounted.current && next === latest.current) setDevice("saved");
      })
      .catch((error) => {
        if (mounted.current && next === latest.current) {
          if (error instanceof DraftAssetUnavailable) setProblem(error.message);
          setDevice(error instanceof DraftConflict ? "conflict" : "error");
        }
      });
  }
  function change(patch: Partial<Draft>) {
    const next = {
      ...latest.current,
      ready: false,
      ...patch,
      plan: getActorPlan(),
    };
    latest.current = next;
    setDraft(next);
    persist(next);
  }
  function go(step: number) {
    if (busy || !initialized) return;
    setProblem("");
    setRemoving(false);
    shouldFocus.current = true;
    change({ step });
  }
  function advance() {
    const messages = [
      "Choose a photo or video to continue.",
      draft.narration && !narrationAllowed
        ? "Review the recording's privacy and public reuse permission before continuing."
        : `Add a separate spoken explanation at least ${minimum} long.`,
      "Choose a collection, country and a town or neighbourhood, and confirm permission. Use a finer area than a large city.",
    ];
    if (!complete[draft.step]) {
      setProblem(
        draft.step === 2 && !validStylingCredit(draft.stylingCredit)
          ? creditError
          : messages[draft.step],
      );
      return;
    }
    go(draft.step + 1);
  }

  async function chooseMedia(file?: File) {
    if (!file) return;
    if (!/^(image|video)\//.test(file.type) || file.type === "image/svg+xml") {
      setProblem(
        "Choose a photo or video your browser can display, such as JPEG, PNG or MP4.",
      );
      return;
    }
    if (file.size > 64 * 1024 * 1024 || !file.size) {
      setProblem("Choose a non-empty file up to 64 MB for this device draft.");
      return;
    }
    setProblem("");
    setInspecting(true);
    try {
      await inspectVisualMedia(file);
      const item = await addLibraryItem(
        file,
        file.name,
        file.type.startsWith("video/") ? "video" : "image",
      );
      if (mounted.current)
        change({
          media: file,
          mediaId: item.id,
          mediaKind: file.type.startsWith("video/") ? "video" : "image",
          mediaName: file.name,
          sampleMedia: false,
          stylingCredit: undefined,
          rights: false,
        });
    } catch (error) {
      if (mounted.current)
        setProblem(
          error instanceof Error
            ? error.message
            : "This media could not be read.",
        );
    } finally {
      if (mounted.current) setInspecting(false);
    }
  }

  async function useSampleMedia() {
    if (busy || latest.current.media || latest.current.narration) return;
    setInspecting(true);
    setProblem("");
    const actorId = getActorId();
    try {
      const files = await Promise.all([
        fetch("/media/social/braid-process-1.webp"),
        fetch("/review/creator-explanation.mp3"),
        fetch("/review/creator-explanation.txt"),
      ]);
      if (files.some((response) => !response.ok))
        throw new Error(
          "Sample files are unavailable. Reconnect or upload your own.",
        );
      const [photo, audio, transcript] = await Promise.all([
        files[0].blob(),
        files[1].blob(),
        files[2].text(),
      ]);
      const media = new File([photo], "Sample knotless braids.webp", {
        type: "image/webp",
      });
      const narration = new File([audio], "Sample braid explanation.mp3", {
        type: "audio/mpeg",
      });
      const [, seconds] = await Promise.all([
        inspectVisualMedia(media),
        measureNarration(narration),
      ]);
      if (!hasRequiredDuration(seconds, getActorPlan()) || !transcript.trim())
        throw new Error(
          "The sample narration couldn't be verified. Try uploading your own.",
        );
      if (!mounted.current || getActorId() !== actorId) return;
      const [visual, voice] = await addLibraryItems([
        { blob: media, name: media.name, kind: "image" },
        { blob: narration, name: narration.name, kind: "audio" },
      ]);
      if (!mounted.current || getActorId() !== actorId) return;
      change({
        media,
        mediaName: media.name,
        mediaId: visual.id,
        mediaKind: "image",
        narration,
        narrationId: voice.id,
        narrationMarkedPrivate: false,
        publicNarrationConsentFor: undefined,
        narrationName: narration.name,
        seconds,
        transcript: transcript.trim(),
        autoPublishTranscript: false,
        useTranscript: false,
        privateNarration: false,
        rights: false,
        collection: "",
        country: "",
        locality: "",
        localityParent: "",
        stylingCredit: undefined,
        sampleMedia: true,
      });
    } catch (error) {
      if (mounted.current)
        setProblem(
          error instanceof Error
            ? error.message
            : "Could not open sample media.",
        );
    } finally {
      if (mounted.current) setInspecting(false);
    }
  }

  async function acceptAudio(
    blob: Blob,
    name: string,
    wasInterrupted = false,
    libraryId?: string,
  ) {
    if (!blob.size || blob.size > 24 * 1024 * 1024) {
      setCapturing("idle");
      setProblem("Choose a non-empty audio recording up to 24 MB.");
      return;
    }
    setCapturing("checking");
    try {
      const seconds = await measureNarration(blob);
      const id = libraryId ?? (await addLibraryItem(blob, name, "audio")).id;
      if (!mounted.current) return;
      change({
        narration: blob,
        narrationId: id,
        privateNarration:
          latest.current.privateNarration && atLeast(getActorPlan(), "Pro"),
        narrationMarkedPrivate: false,
        publicNarrationConsentFor: undefined,
        narrationName: name,
        seconds,
        transcript: "",
        useTranscript: false,
        autoPublishTranscript: false,
      });
      setProblem(
        !hasRequiredDuration(seconds, latest.current.plan)
          ? `This clip is shorter than ${timeLabel(narrationMinimum(latest.current.plan))}. Record or select a longer explanation.`
          : wasInterrupted
            ? "Recording stopped when the microphone disconnected. Listen before continuing."
            : "",
      );
    } catch (error) {
      if (mounted.current)
        setProblem(
          error instanceof Error
            ? error.message
            : "This recording could not be read.",
        );
    } finally {
      if (mounted.current) setCapturing("idle");
    }
  }
  async function startRecording() {
    setProblem("");
    setCapturing("request");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const next = new MediaRecorder(stream);
      recorder.current = next;
      const chunks: Blob[] = [];
      let interrupted = false;
      next.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      const stopIfInterrupted = () => {
        interrupted = true;
        if (next.state !== "inactive") next.stop();
      };
      next.onerror = stopIfInterrupted;
      next.stream.getAudioTracks().forEach((track) => {
        track.onended = stopIfInterrupted;
      });
      next.onstop = () => {
        next.stream.getTracks().forEach((track) => {
          track.onended = null;
          track.stop();
        });
        recorder.current = null;
        if (mounted.current)
          void acceptAudio(
            new Blob(chunks, { type: next.mimeType || chunks[0]?.type }),
            "Recorded explanation",
            interrupted,
          );
      };
      clockStart.current = Date.now();
      setElapsed(0);
      next.start(1000);
      setCapturing("record");
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      recorder.current = null;
      if (!mounted.current) return;
      setCapturing("idle");
      setProblem(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Microphone access was declined. Enable it in your browser or choose a separate audio file."
          : "The microphone is unavailable. Choose a separate audio file or try another microphone.",
      );
    }
  }
  async function addPost() {
    if (addingPost || device !== "saved") return;
    setAddingPost(true);
    setProblem("");
    try {
      const id = await addReadyDraftToFeed(stored.current.revision);
      window.location.assign(
        "/post/?owner=" +
          encodeURIComponent(getActorId()) +
          "&id=" +
          encodeURIComponent(id),
      );
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "Could not add the post to this device. Your draft is still saved.",
      );
      setHistoryRefresh((v) => v + 1);
      setAddingPost(false);
    }
  }

  function saveCollection() {
    const value = newCollection.trim();
    if (!value) {
      setProblem("Enter a name for your collection.");
      return;
    }
    const existing = latest.current.collections.find(
      (item) => item.toLowerCase() === value.toLowerCase(),
    );
    const collection = existing || value;
    change({
      collection,
      collections: existing
        ? latest.current.collections
        : [...latest.current.collections, value],
    });
    setAddingCollection(false);
    setNewCollection("");
    setProblem("");
  }
  const preview =
    photo &&
    (draft.mediaKind === "video" ? (
      <video
        className="st-preview-media"
        src={photo}
        controls
        preload="metadata"
        playsInline
      />
    ) : (
      <img
        className="st-preview-media"
        src={photo}
        alt={draft.alt || "Your selected hairstyle"}
      />
    ));
  function setRecordingPrivacy(makePrivate: boolean) {
    change({
      privateNarration: makePrivate,
      narrationMarkedPrivate: Boolean(
        draft.narration &&
          (makePrivate ||
            draft.privateNarration ||
            draft.narrationMarkedPrivate),
      ),
      publicNarrationConsentFor: undefined,
      autoPublishTranscript: false,
      useTranscript: false,
    });
  }
  const reusePermission = draft.narration && needsPublicConsent && (
    <div className="st-alert">
      <p>
        {history === "private"
          ? "This recording was marked private. Earlier posts keep their own permissions."
          : "This recording has an incomplete privacy history. Decide whether to share it here."}
      </p>
      <label className="st-checkbox">
        <input
          type="checkbox"
          checked={draft.publicNarrationConsentFor === consentKey}
          onChange={(event) =>
            change({
              publicNarrationConsentFor: event.target.checked
                ? consentKey
                : undefined,
            })
          }
        />
        <span>
          Allow this recording and its transcript to be public on this post.
        </span>
      </label>
    </div>
  );
  const safeReady =
    draft.ready && complete.every(Boolean) && device === "saved";

  return (
    <section
      className="hair-studio"
      data-media={!!draft.media}
      aria-labelledby="st-title"
    >
      <header className="st-header">
        <h1 id="st-title">Create a post</h1>
        <div className="st-byline">
          <AccountPortrait account={actor} size={40} />
          <div>
            <strong>{actor.name}</strong>
            <small>
              {actor.kind} · {actor.plan}
            </small>
          </div>
          {!busy && device === "saved" ? (
            <Link
              href={accountUrl("/studio/")}
              aria-label={"Switch account, posting as " + actor.name}
            >
              Switch
            </Link>
          ) : (
            <span className="st-switch-paused" aria-hidden="true">
              Switch
            </span>
          )}
        </div>
      </header>
      <div className="st-layout">
        <section
          id="st-editor"
          className="st-editor"
          aria-label="Post editor"
          tabIndex={-1}
        >
          <nav className="st-steps" aria-label="Publishing steps">
            {steps.map((label, index) => (
              <button
                key={label}
                disabled={
                  !initialized ||
                  busy ||
                  (index > draft.step &&
                    !complete.slice(0, index).every(Boolean))
                }
                aria-current={index === draft.step ? "step" : undefined}
                onClick={() => go(index)}
              >
                <span>{complete[index] ? "✓" : index + 1}</span>
                {label}
              </button>
            ))}
          </nav>
          <div className="st-pane" aria-busy={!initialized}>
            {draft.media && (
              <a className="st-jump" href="#st-preview">
                <Icon name="grid" size={17} />
                View draft preview
              </a>
            )}
            {!initialized ? (
              <p role="status">Opening your device draft…</p>
            ) : (
              <>
                {draft.step === 0 && (
                  <>
                    <h2 ref={pane} tabIndex={-1}>
                      What caught your eye?
                    </h2>
                    <p>
                      Anyone can share inspiration. Choose a photo or video you
                      have permission to post. You’ll add a voice note next.
                    </p>
                    <label className="st-drop">
                      <input
                        type="file"
                        accept="image/*,video/*"
                        disabled={busy}
                        aria-label="Choose a photo or video"
                        onChange={(e) => {
                          void chooseMedia(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                      <span className="st-drop-icon">
                        <MediaIcon />
                      </span>
                      <strong>
                        {inspecting
                          ? "Checking your media…"
                          : draft.media
                            ? "Replace photo or video"
                            : "Choose a photo or video"}
                      </strong>
                      <small>
                        {draft.media
                          ? draft.mediaName
                          : "Image or video · Up to 64 MB"}
                      </small>
                    </label>
                    <CameraCapture
                      disabled={inspecting}
                      onActive={setCameraActive}
                      onCapture={(file) => void chooseMedia(file)}
                    />
                    {!draft.media && !draft.narration && !cameraActive && (
                      <details className="st-more-context">
                        <summary className="st-sample">
                          <img
                            src="/media/social/braid-process-1-sm.webp"
                            width={42}
                            height={42}
                            alt=""
                            loading="lazy"
                          />
                          <span>
                            Try sample media
                            <small>Braids · Photo and voice</small>
                          </span>
                          <Icon name="down" size={19} />
                        </summary>
                        <p>
                          A fictional braid photo, a separate spoken explanation
                          and its transcript. The draft stays in this browser.
                        </p>
                        <button
                          className="st-secondary"
                          type="button"
                          disabled={busy}
                          onClick={() => void useSampleMedia()}
                        >
                          Use sample photo and narration
                        </button>
                      </details>
                    )}
                    {draft.sampleMedia && (
                      <p role="status">
                        Sample photo and narration added. Choose your collection
                        and location before sharing.
                      </p>
                    )}
                    {!busy && (
                      <LibraryPicker
                        onSelect={(item, blob) => {
                          if (item.kind === "audio") return;
                          setProblem("");
                          change({
                            media: blob,
                            mediaId: item.id,
                            mediaName: item.name,
                            sampleMedia: false,
                            stylingCredit: undefined,
                            mediaKind: item.kind,
                            rights: false,
                          });
                        }}
                      />
                    )}
                    {draft.media && (
                      <label className="st-field">
                        Image or video description <small>Optional</small>
                        <textarea
                          rows={2}
                          maxLength={500}
                          value={draft.alt}
                          onChange={(e) => change({ alt: e.target.value })}
                          placeholder="Describe the shape, texture and details someone would see."
                        />
                      </label>
                    )}
                  </>
                )}
                {draft.step === 1 && (
                  <>
                    <h2 ref={pane} tabIndex={-1}>
                      Tell the story behind the post
                    </h2>
                    <p>
                      What stands out to you? Share your thoughts for at least{" "}
                      {minimum} in a separate voice recording.
                    </p>
                    <div className="st-audio-panel">
                      <span
                        className="st-duration"
                        role="timer"
                        aria-label="Narration duration"
                      >
                        {capturing === "record"
                          ? timeLabel(elapsed)
                          : timeLabel(draft.seconds)}
                      </span>
                      <progress
                        className="st-progress"
                        aria-label="Progress to the minimum narration length"
                        max={narrationMinimum(draft.plan)}
                        value={capturing === "record" ? elapsed : draft.seconds}
                      />
                      <small role="status">
                        {capturing === "record"
                          ? elapsed >= narrationMinimum(draft.plan)
                            ? "Still recording. Stop when you’re finished."
                            : "Recording · Keep this page open."
                          : minimum + " minimum"}
                      </small>
                      {capturing === "record" ? (
                        <button
                          className="st-primary"
                          type="button"
                          onClick={() => recorder.current?.stop()}
                        >
                          Stop recording
                        </button>
                      ) : (
                        canRecord && (
                          <button
                            className="st-primary"
                            type="button"
                            disabled={busy}
                            onClick={startRecording}
                          >
                            {capturing === "request"
                              ? "Waiting for microphone…"
                              : draft.narration
                                ? "Record again"
                                : "Record explanation"}
                          </button>
                        )
                      )}
                      {!canRecord && (
                        <p>
                          Live recording is unavailable in this browser. Choose
                          a recording below.
                        </p>
                      )}
                      <label className="st-file-link">
                        <input
                          type="file"
                          accept="audio/*"
                          disabled={busy}
                          aria-label="Choose an audio file"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (
                              file &&
                              (file.type.startsWith("audio/") ||
                                (!file.type &&
                                  /\.(mp3|m4a|wav|ogg|opus|aac|flac)$/i.test(
                                    file.name,
                                  )))
                            )
                              void acceptAudio(file, file.name);
                            else if (file)
                              setProblem("Choose a separate audio recording.");
                          }}
                        />
                        Choose an audio file
                      </label>
                    </div>
                    {!busy && (
                      <LibraryPicker
                        audio
                        onSelect={(item, blob) =>
                          void acceptAudio(blob, item.name, false, item.id)
                        }
                      />
                    )}
                    {atLeast(actor.plan, "Pro") ? (
                      <label className="st-checkbox">
                        <input
                          type="checkbox"
                          checked={draft.privateNarration}
                          onChange={(event) =>
                            setRecordingPrivacy(event.target.checked)
                          }
                        />
                        <span>
                          Keep the recording and transcript private. Their
                          information can still appear in the article.
                        </span>
                      </label>
                    ) : draft.privateNarration ? (
                      <div className="st-alert">
                        <p>
                          This draft has private narration. Your current plan
                          offers public narration. Choose a new recording or
                          review public reuse of this one.
                        </p>
                        <button
                          type="button"
                          onClick={() => setRecordingPrivacy(false)}
                        >
                          Review public reuse
                        </button>
                      </div>
                    ) : (
                      <p>
                        On a live post, readers can play your narration. Private
                        recordings are available on Pro and above.
                      </p>
                    )}
                    {reusePermission}
                    <details className="st-more-context">
                      <summary>Add more context</summary>
                      <RichText
                        label="Private notes for your article"
                        value={draft.context}
                        maxLength={12000}
                        onChange={(context) => change({ context })}
                      />
                      <small>
                        These notes are private. Their information may be used
                        in your public article. Leave out sensitive details.
                      </small>
                    </details>
                    {draft.narration && (
                      <details className="st-more-context">
                        <summary>Add or correct the transcript</summary>
                        <label className="st-field">
                          Exact words of the separate recording
                          <textarea
                            rows={4}
                            maxLength={16000}
                            value={draft.transcript ?? ""}
                            onChange={(e) =>
                              change({
                                transcript: e.target.value,
                                autoPublishTranscript: false,
                              })
                            }
                          />
                          <small>
                            {draft.privateNarration
                              ? "Only your account sees the recording and transcript."
                              : "A transcript makes the recording available to listeners and readers. Until you add one, playback stays in your account."}
                          </small>
                        </label>
                        {!draft.privateNarration && (
                          <label className="st-checkbox">
                            <input
                              type="checkbox"
                              checked={draft.autoPublishTranscript === true}
                              disabled={!draft.transcript?.trim()}
                              onChange={(e) =>
                                change({
                                  autoPublishTranscript: e.target.checked,
                                })
                              }
                            />{" "}
                            I checked this transcript and approve publishing it
                            as a separate, labeled transcript edition if it has
                            300 words of distinct detail. The post appears
                            first.
                          </label>
                        )}
                      </details>
                    )}
                    {capturing === "checking" && (
                      <p role="status">Checking the audio duration…</p>
                    )}
                    {audio && (
                      <div className="st-playback">
                        <strong>{draft.narrationName}</strong>
                        <audio controls preload="metadata" src={audio} />
                      </div>
                    )}
                  </>
                )}
                {draft.step === 2 && (
                  <>
                    <h2 ref={pane} tabIndex={-1}>
                      Add the details
                    </h2>
                    <p>
                      Choose one of your collections and a public location for
                      this post.
                    </p>
                    <label className="st-field">
                      Post title <small>Optional</small>
                      <input
                        value={draft.title}
                        maxLength={100}
                        onChange={(e) => change({ title: e.target.value })}
                        placeholder="e.g. Shoulder-length copper twists"
                      />
                    </label>
                    <label className="st-field">
                      Caption <small>Optional</small>
                      <textarea
                        value={draft.caption}
                        maxLength={1000}
                        rows={3}
                        onChange={(e) => change({ caption: e.target.value })}
                        placeholder="Tell people about this look. Add any #tags you use."
                      />
                    </label>
                    <label className="st-field">
                      Your collection
                      <select
                        value={draft.collection}
                        onChange={(e) => change({ collection: e.target.value })}
                      >
                        <option value="">Choose a collection</option>
                        {draft.collections.map((item) => (
                          <option key={item}>{item}</option>
                        ))}
                      </select>
                    </label>
                    {!addingCollection ? (
                      <button
                        className="st-text-btn"
                        onClick={() => setAddingCollection(true)}
                      >
                        Create a collection
                      </button>
                    ) : (
                      <div className="st-new-coll">
                        <label className="st-field">
                          New collection name
                          <input
                            maxLength={64}
                            value={newCollection}
                            onChange={(e) => setNewCollection(e.target.value)}
                          />
                        </label>
                        <button
                          className="st-secondary"
                          onClick={saveCollection}
                        >
                          Add collection
                        </button>
                        <button
                          className="st-text-btn"
                          onClick={() => setAddingCollection(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    <label className="st-field">
                      Content domain
                      <select
                        value={draft.domain}
                        onChange={() => change({ domain: "Hair" })}
                      >
                        <option>Hair</option>
                      </select>
                    </label>
                    <StylingCreditField
                      value={draft.stylingCredit}
                      publisher={actor.name}
                      onChange={(stylingCredit) => change({ stylingCredit })}
                    />
                    <label className="st-field">
                      Style category <small>Optional</small>
                      <select
                        value={draft.category ?? ""}
                        onChange={(e) => change({ category: e.target.value })}
                      >
                        <option value="">Choose a category</option>
                        {profileCategories.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <UseMyLocation
                      onChoose={(place) =>
                        change({
                          country: place.country,
                          locality: place.name,
                          localityParent: place.parent,
                        })
                      }
                    />
                    <div className="st-field-row">
                      <label className="st-field">
                        Country
                        <select
                          value={draft.country}
                          onChange={(e) =>
                            change({
                              country: e.target.value,
                              locality: "",
                              localityParent: "",
                            })
                          }
                        >
                          <option value="">Choose a country</option>
                          {regions.map(({ code, name }) => (
                            <option value={code} key={code}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="st-field">
                        Town or neighbourhood
                        <input
                          maxLength={100}
                          value={draft.locality}
                          onChange={(e) => change({ locality: e.target.value })}
                          list="st-known-areas"
                          placeholder="e.g. Osu"
                          aria-describedby="st-locality-note"
                        />
                        <datalist id="st-known-areas">
                          {areas.map((area) => (
                            <option value={area} key={area} />
                          ))}
                        </datalist>
                        <small id="st-locality-note">
                          Use a specific public area. Leave out street and home
                          addresses.
                        </small>
                      </label>
                    </div>
                    {draft.locality.trim() &&
                      !resolvePlace(draft.country, draft.locality) && (
                        <label className="st-field">
                          Parent city or district
                          <input
                            value={draft.localityParent ?? ""}
                            maxLength={100}
                            onChange={(e) =>
                              change({ localityParent: e.target.value })
                            }
                            placeholder="e.g. Cape Coast Metropolitan"
                          />
                          <small>
                            A named settlement outside the example catalogue is
                            provisional. Paid local targeting needs an approved
                            place.
                          </small>
                        </label>
                      )}
                    {resolvePlace(draft.country, draft.locality) && (
                      <p>
                        {resolvePlace(draft.country, draft.locality)?.name} ·{" "}
                        {resolvePlace(draft.country, draft.locality)?.parent}
                      </p>
                    )}
                    <label className="st-checkbox">
                      <input
                        type="checkbox"
                        checked={draft.rights}
                        onChange={(e) => change({ rights: e.target.checked })}
                      />
                      <span>
                        I have the right to share this media and recording,
                        including permission from everyone shown or heard.
                      </span>
                    </label>
                  </>
                )}
                {draft.step === 3 && (
                  <>
                    <h2 ref={pane} tabIndex={-1}>
                      {safeReady
                        ? "Draft ready on this device"
                        : "Review your post"}
                    </h2>
                    <p>
                      {safeReady
                        ? "Publishing adds this post to your collection. Other preview accounts and guests using this browser can view it through its link."
                        : "Check the media and its details before marking this private draft ready."}
                    </p>
                    {reusePermission}
                    {draft.privateNarration && !atLeast(actor.plan, "Pro") && (
                      <button
                        type="button"
                        className="st-secondary"
                        onClick={() => go(1)}
                      >
                        Review recording privacy
                      </button>
                    )}
                    <dl className="st-summary">
                      <div>
                        <dt>Post</dt>
                        <dd>{draft.title || draft.mediaName}</dd>
                      </div>
                      <div>
                        <dt>Collection</dt>
                        <dd>{draft.collection}</dd>
                      </div>
                      <div>
                        <dt>Post location</dt>
                        <dd>
                          {[
                            draft.locality.trim(),
                            draft.country && regionNames.of(draft.country),
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </dd>
                      </div>
                      <div>
                        <dt>Explanation</dt>
                        <dd>
                          {timeLabel(draft.seconds)} ·{" "}
                          {draft.privateNarration
                            ? "Private recording"
                            : draft.transcript?.trim()
                              ? "Playback with transcript"
                              : "Playback held until transcript is added"}
                        </dd>
                      </div>
                      <div>
                        <dt>Posted by</dt>
                        <dd>{actor.name}</dd>
                      </div>
                      <div>
                        <dt>Credit</dt>
                        <dd>
                          {creditName(draft.stylingCredit, actor.name) ||
                            "No credit"}
                        </dd>
                      </div>
                      <div>
                        <dt>Sharing permission</dt>
                        <dd>{draft.rights ? "Confirmed by you" : "Missing"}</dd>
                      </div>
                    </dl>
                    {draft.mediaKind === "video" && (
                      <p>
                        Publishing this video uses one of{" "}
                        {monthlyVideoUses[actor.plan]} monthly video uses.
                        Reusing a file uses another publication slot.
                      </p>
                    )}
                    {audio && (
                      <audio
                        controls
                        src={audio}
                        preload="metadata"
                        aria-label="Review your spoken explanation"
                      />
                    )}
                  </>
                )}
                {problem && (
                  <p className="st-alert" role="alert">
                    {problem}
                  </p>
                )}
                {device === "error" && (
                  <p className="st-alert" role="alert">
                    Your latest changes are still in this tab. Choose any
                    missing file again, or retry if browser storage is
                    unavailable.{" "}
                    <button onClick={() => persist(latest.current)}>
                      Retry save
                    </button>
                  </p>
                )}
                {device === "conflict" && (
                  <p className="st-alert" role="alert">
                    Another tab saved a newer draft. Your edits are still
                    visible here.{" "}
                    <button onClick={() => window.location.reload()}>
                      Open the saved version
                    </button>
                  </p>
                )}
                <div className="st-actions">
                  {safeReady && draft.step === 3 && (
                    <button
                      className="st-primary"
                      disabled={busy}
                      onClick={addPost}
                    >
                      {addingPost
                        ? "Adding your post…"
                        : "Publish to this device"}
                    </button>
                  )}
                  {draft.step > 0 && (
                    <button
                      className="st-secondary"
                      disabled={busy}
                      onClick={() => go(draft.step - 1)}
                    >
                      Back
                    </button>
                  )}
                  {draft.step < 3 ? (
                    <button
                      className="st-primary"
                      disabled={busy}
                      onClick={advance}
                    >
                      Continue
                    </button>
                  ) : (
                    !safeReady && (
                      <button
                        className="st-primary"
                        disabled={
                          !complete.every(Boolean) || device !== "saved"
                        }
                        onClick={() => {
                          setProblem("");
                          shouldFocus.current = true;
                          change({ ready: true });
                        }}
                      >
                        Mark draft ready
                      </button>
                    )
                  )}
                </div>
              </>
            )}
          </div>
        </section>
        <aside
          className="st-preview"
          id="st-preview"
          aria-label="Draft preview"
          tabIndex={-1}
        >
          {draft.media && (
            <>
              <div className="st-preview-head">
                <h2>Post preview</h2>
                <a className="st-jump" href="#st-editor">
                  Back to editor
                </a>
              </div>
              {preview}
            </>
          )}
          <div className="st-preview-body">
            {draft.media && (
              <>
                <strong>{draft.title || draft.mediaName}</strong>
                <p>
                  {[
                    draft.collection || "No collection selected",
                    draft.country && regionNames.of(draft.country),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </>
            )}
            <div className="st-device" role="status">
              {device === "saved" && draft.media
                ? "Saved on this device"
                : deviceLabel[device]}
            </div>
            <small>
              Each account keeps one private draft on this device. Clearing site
              data removes it.
            </small>
            {initialized &&
              draft.media &&
              !busy &&
              (removing ? (
                <div className="st-delete">
                  <p>
                    Remove this draft? Files already in Your library will stay
                    there.
                  </p>
                  <button
                    className="st-text-btn"
                    onClick={() => {
                      setRemoving(false);
                      setProblem("");
                      shouldFocus.current = true;
                      change({
                        ...freshDraft(),
                        collections: draft.collections,
                      });
                    }}
                  >
                    Delete draft
                  </button>
                  <button
                    className="st-text-btn"
                    onClick={() => setRemoving(false)}
                  >
                    Keep draft
                  </button>
                </div>
              ) : (
                <button
                  className="st-text-btn"
                  onClick={() => setRemoving(true)}
                >
                  Remove draft
                </button>
              ))}
          </div>
        </aside>
      </div>
    </section>
  );
}
