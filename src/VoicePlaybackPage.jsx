import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./voice-playback.css";
import { scheduleScrollReset } from "./lib/scrollReset.js";

const SUPPORT_EMAIL = "sugawara@saltlight.co.jp";
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const voiceNumber = (index) => `声 ${String(index + 1).padStart(2, "0")}`;
const storageKey = (publicId, kind) => `tateyoko.voice.${publicId}.${kind}.v1`;

function videoBrightnessFilter(value) {
  const parsed = Number(value);
  const percent = Number.isFinite(parsed) ? Math.min(30, Math.max(-20, Math.round(parsed))) : 0;
  return `brightness(${100 + percent}%)`;
}

function readStored(key, fallback = null) {
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function formatTime(seconds) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return `${Math.floor(safe / 60)}:${String(Math.floor(safe % 60)).padStart(2, "0")}`;
}

function partLabel(index, count) {
  if (index === 0) return "最初に残した声";
  return count > 2 ? `語り足し ${index}` : "あとから語り足した声";
}

export default function VoicePlaybackPage({ supabaseClient, publicId }) {
  const audioRef = useRef(null);
  const videoRef = useRef(null);
  const autoplayRef = useRef(false);
  const transitionTimerRef = useRef(null);
  const [partTransition, setPartTransition] = useState(null);
  const assetUrlCacheRef = useRef(new Map());
  const [publication, setPublication] = useState(null);
  const [status, setStatus] = useState("loading");
  const [screen, setScreen] = useState("home");
  const [accessCode, setAccessCode] = useState("");
  const [accessError, setAccessError] = useState(false);
  const [currentItemIndex, setCurrentItemIndex] = useState(0);
  const [currentPartIndex, setCurrentPartIndex] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playedItems, setPlayedItems] = useState(() => new Set());
  const [savedProgress, setSavedProgress] = useState(null);
  const [currentAudioUrl, setCurrentAudioUrl] = useState("");
  const [currentPhotoUrls, setCurrentPhotoUrls] = useState([]);
  const [assetStatus, setAssetStatus] = useState("idle");
  const [assetRetry, setAssetRetry] = useState(0);
  const [currentVideoIndex, setCurrentVideoIndex] = useState(0);
  const [currentVideoUrl, setCurrentVideoUrl] = useState("");
  const [currentVideoPosterUrl, setCurrentVideoPosterUrl] = useState("");
  const [currentVideoAudioUrl, setCurrentVideoAudioUrl] = useState("");
  const [videoAssetStatus, setVideoAssetStatus] = useState("idle");

  const progressKey = storageKey(publicId, "progress");
  const accessKey = storageKey(publicId, "access");

  useEffect(
    () => scheduleScrollReset(),
    [screen, currentItemIndex, currentVideoIndex]
  );

  const loadPublication = useCallback(async (code = "") => {
    setStatus("loading");
    const storedAccess = readStored(accessKey, {});
    const { data, error } = await supabaseClient.functions.invoke("public-voice", {
      body: {
        publicId,
        accessCode: code,
        accessToken: storedAccess?.token || ""
      }
    });

    if (!error && data?.codeRequired) {
      setAccessError(Boolean(data.invalidCode));
      setStatus("locked");
      return;
    }
    if (error || !data?.success || !data?.publication) {
      setPublication(null);
      setStatus("unavailable");
      return;
    }

    if (data.accessToken) {
      window.localStorage.setItem(accessKey, JSON.stringify({ token: data.accessToken }));
    }
    const progress = readStored(progressKey, null);
    setSavedProgress(progress);
    setPlayedItems(new Set(Array.isArray(progress?.playedItems) ? progress.playedItems : []));
    setPublication(data.publication);
    setAccessError(false);
    setAccessCode("");
    setStatus("ready");
  }, [accessKey, progressKey, publicId, supabaseClient]);

  useEffect(() => { loadPublication(); }, [loadPublication]);
  useEffect(() => {
    document.body.classList.add("voice-page-active");
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex,nofollow,noarchive";
    document.head.appendChild(robots);
    return () => {
      document.body.classList.remove("voice-page-active");
      robots.remove();
    };
  }, []);

  const items = publication?.items || [];
  const videos = publication?.videos || [];
  const hasVoices = items.length > 0;
  const hasVideos = videos.length > 0;
  const contentsLabel = hasVoices ? (hasVideos ? "声・ビデオを選ぶ" : "声を選ぶ") : "ビデオを選ぶ";
  const currentItem = items[currentItemIndex] || null;
  const currentAsset = currentItem?.audio?.[currentPartIndex] || null;
  const currentVideo = videos[currentVideoIndex] || null;

  useEffect(() => {
    setPartTransition(null);
    if (screen !== "player") return undefined;
    return () => {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
      autoplayRef.current = false;
    };
  }, [screen]);

  const resolveAssetUrl = useCallback(async ({ itemOrder, assetIndex, videoIndex, kind }) => {
    const cacheKey = kind.startsWith("video")
      ? `${kind}:video:${videoIndex}`
      : `${kind}:${itemOrder}:${assetIndex}`;
    const cached = assetUrlCacheRef.current.get(cacheKey);
    if (cached?.url && cached.expiresAt > Date.now()) return cached.url;

    const storedAccess = readStored(accessKey, {});
    const { data, error } = await supabaseClient.functions.invoke("public-voice", {
      body: {
        action: "asset",
        publicId,
        itemOrder,
        assetIndex,
        videoIndex,
        kind,
        accessToken: storedAccess?.token || ""
      }
    });
    if (error || !data?.success || !data?.asset?.url) throw new Error("asset unavailable");

    const lifetimeSeconds = Math.max(60, Number(data.asset.expiresInSeconds || 0));
    assetUrlCacheRef.current.set(cacheKey, {
      url: data.asset.url,
      expiresAt: Date.now() + Math.max(30, lifetimeSeconds - 60) * 1000
    });
    return data.asset.url;
  }, [accessKey, publicId, supabaseClient]);

  useEffect(() => {
    if (screen !== "video" || !currentVideo) return undefined;
    let cancelled = false;
    setVideoAssetStatus("loading");
    setCurrentVideoUrl("");
    setCurrentVideoPosterUrl("");
    setCurrentVideoAudioUrl("");

    const videoRequest = resolveAssetUrl({
      videoIndex: currentVideo.videoIndex,
      kind: "video"
    });
    const posterRequest = currentVideo.hasPoster
      ? resolveAssetUrl({ videoIndex: currentVideo.videoIndex, kind: "video_poster" }).catch(() => "")
      : Promise.resolve("");

    Promise.all([videoRequest, posterRequest])
      .then(([videoUrl, posterUrl]) => {
        if (cancelled) return;
        setCurrentVideoUrl(videoUrl);
        setCurrentVideoPosterUrl(posterUrl);
        setVideoAssetStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setVideoAssetStatus("error");
      });

    return () => {
      cancelled = true;
      videoRef.current?.pause?.();
    };
  }, [assetRetry, currentVideo, resolveAssetUrl, screen]);

  useEffect(() => {
    if (screen !== "player" || !currentItem || !currentAsset) return undefined;
    let cancelled = false;
    setAssetStatus("loading");
    setCurrentAudioUrl("");
    setIsPlaying(false);

    resolveAssetUrl({
      itemOrder: currentItem.order,
      assetIndex: currentAsset.assetIndex,
      kind: "audio"
    })
      .then((audioUrl) => {
        if (cancelled) return;
        setCurrentAudioUrl(audioUrl);
        setAssetStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        autoplayRef.current = false;
        setIsPlaying(false);
        setAssetStatus("error");
      });

    return () => { cancelled = true; };
  }, [assetRetry, currentAsset, currentItem, resolveAssetUrl, screen]);

  // Photos belong to the question, not an individual recording. Keep them
  // mounted while the next recording loads so the page does not jump.
  useEffect(() => {
    if (screen !== "player" || !currentItem) return undefined;
    let cancelled = false;
    setCurrentPhotoUrls([]);
    Promise.all((currentItem.photos || []).map(async (photo) => ({
      ...photo,
      url: await resolveAssetUrl({ itemOrder: currentItem.order, assetIndex: photo.assetIndex, kind: "photo" })
    }))).then((photos) => {
      if (!cancelled) setCurrentPhotoUrls(photos);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [currentItem, resolveAssetUrl, screen]);

  const saveProgress = useCallback((overrides = {}) => {
    if (!publication || !currentItem) return;
    const payload = {
      itemIndex: currentItemIndex,
      partIndex: currentPartIndex,
      time: currentTime,
      playedItems: Array.from(playedItems),
      updatedAt: Date.now(),
      ...overrides
    };
    window.localStorage.setItem(progressKey, JSON.stringify(payload));
    setSavedProgress(payload);
  }, [currentItem, currentItemIndex, currentPartIndex, currentTime, playedItems, progressKey, publication]);

  const saveProgressRef = useRef(saveProgress);
  saveProgressRef.current = saveProgress;
  useEffect(() => {
    if (screen !== "player") return undefined;
    const persist = () => saveProgressRef.current();
    const timer = window.setInterval(persist, 5000);
    window.addEventListener("pagehide", persist);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", persist);
    };
  }, [screen]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentAudioUrl || screen !== "player") return;
    const seekTo = clamp(currentTime, 0, Number.MAX_SAFE_INTEGER);
    const onLoaded = () => {
      if (seekTo > 0) audio.currentTime = Math.min(seekTo, audio.duration || seekTo);
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      if (autoplayRef.current) audio.play().catch(() => setIsPlaying(false));
      autoplayRef.current = false;
    };
    audio.addEventListener("loadedmetadata", onLoaded, { once: true });
    audio.load();
    return () => audio.removeEventListener("loadedmetadata", onLoaded);
    // Time is applied only when changing audio; regular progress updates must not reload it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentAudioUrl, currentItemIndex, currentPartIndex, screen]);

  const groupedItems = useMemo(() => {
    const groups = [];
    items.forEach((item, index) => {
      const title = item.chapterTitle || "語り";
      let group = groups.find((entry) => entry.title === title);
      if (!group) {
        group = { title, entries: [] };
        groups.push(group);
      }
      group.entries.push({ item, index });
    });
    return groups;
  }, [items]);

  function openStory(itemIndex, partIndex = 0, time = 0, autoplay = true) {
    window.clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = null;
    setPartTransition(null);
    const nextIndex = clamp(itemIndex, 0, Math.max(items.length - 1, 0));
    const nextPart = clamp(partIndex, 0, Math.max((items[nextIndex]?.audio?.length || 1) - 1, 0));
    if (screen === "player" && nextIndex === currentItemIndex && nextPart === currentPartIndex && currentAudioUrl) {
      seekTo(time);
      if (autoplay) audioRef.current?.play().catch(() => setIsPlaying(false));
      saveProgress({ time });
      return;
    }
    audioRef.current?.pause();
    autoplayRef.current = autoplay;
    setIsPlaying(false);
    setCurrentAudioUrl("");
    setCurrentItemIndex(nextIndex);
    setCurrentPartIndex(nextPart);
    setCurrentTime(time);
    setDuration(0);
    setScreen("player");
    saveProgress({ itemIndex: nextIndex, partIndex: nextPart, time });
  }

  function openVideo(videoIndex) {
    window.clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current=null;
    autoplayRef.current=false;
    audioRef.current?.pause();
    setIsPlaying(false);
    setCurrentVideoUrl("");
    setCurrentVideoIndex(clamp(videoIndex, 0, Math.max(videos.length - 1, 0)));
    setScreen("video");
  }

  async function openVideoAudio() {
    if (!currentVideo?.hasAudioFallback) return;
    try {
      setVideoAssetStatus("loading-audio");
      const url = await resolveAssetUrl({
        videoIndex: currentVideo.videoIndex,
        kind: "video_audio"
      });
      setCurrentVideoAudioUrl(url);
      setVideoAssetStatus("ready");
    } catch {
      setVideoAssetStatus("error-audio");
    }
  }

  function resumeStory() {
    if (!savedProgress || !items[savedProgress.itemIndex]) return;
    openStory(savedProgress.itemIndex, savedProgress.partIndex || 0, savedProgress.time || 0);
  }

  function togglePlayback() {
    if (partTransition) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
      setPartTransition(null);
      autoplayRef.current = false;
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => setIsPlaying(false));
    else { audio.pause(); saveProgress(); }
  }

  function seekTo(value) {
    window.clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = null;
    setPartTransition(null);
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = clamp(value, 0, duration || 0);
    setCurrentTime(audio.currentTime);
  }

  function moveStory(direction) {
    if (direction < 0 && currentPartIndex > 0) return openStory(currentItemIndex, currentPartIndex - 1, 0);
    if (direction > 0 && currentPartIndex < (currentItem?.audio?.length || 1) - 1) {
      return openStory(currentItemIndex, currentPartIndex + 1, 0);
    }
    const nextIndex = currentItemIndex + direction;
    if (nextIndex >= 0 && nextIndex < items.length) return openStory(nextIndex, direction < 0 ? items[nextIndex].audio.length - 1 : 0, 0);
  }

  function handleEnded() {
    setIsPlaying(false);
    if (currentPartIndex < currentItem.audio.length - 1) {
      const nextPart = currentPartIndex + 1;
      setPartTransition({
        from: partLabel(currentPartIndex, currentItem.audio.length),
        to: partLabel(nextPart, currentItem.audio.length)
      });
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = window.setTimeout(() => openStory(currentItemIndex, nextPart, 0), 1200);
      return;
    }
    const nextPlayed = new Set(playedItems);
    nextPlayed.add(currentItemIndex);
    setPlayedItems(nextPlayed);
    if (currentItemIndex < items.length - 1) {
      openStory(currentItemIndex + 1, 0, 0);
      saveProgress({ itemIndex: currentItemIndex + 1, partIndex: 0, playedItems: Array.from(nextPlayed), time: 0 });
    }
    else {
      saveProgress({ playedItems: Array.from(nextPlayed), time: 0 });
      setIsPlaying(false);
      setScreen("finished");
    }
  }

  async function sharePublication() {
    const shareData = { title: publication.title || "たて糸♾️よこ糸", url: window.location.href };
    if (navigator.share) await navigator.share(shareData).catch(() => {});
    else await navigator.clipboard?.writeText(window.location.href);
  }

  if (status === "loading") return <StateScreen text="声のページをひらいています。" />;
  if (status === "locked") {
    return (
      <main className="voice-page voice-page-state">
        <img src="/site/hp-renewal/tateito-yokoito-wordmark.png" alt="たて糸♾️よこ糸" />
        <h1>この声には暗証番号が<br />設定されています。</h1>
        <form className="voice-access-form" onSubmit={(event) => { event.preventDefault(); loadPublication(accessCode); }}>
          <label htmlFor="voice-access-code">4〜8桁の数字</label>
          <input id="voice-access-code" inputMode="numeric" autoComplete="one-time-code" value={accessCode} onChange={(event) => setAccessCode(event.target.value.replace(/\D/g, "").slice(0, 8))} />
          {accessError && <p>暗証番号が違います。</p>}
          <button type="submit" disabled={accessCode.length < 4}>声のページをひらく</button>
        </form>
      </main>
    );
  }
  if (status !== "ready") return <UnavailableScreen />;

  return (
    <main className="voice-page">
      <header className="voice-page-header">
        <button type="button" className="voice-wordmark" onClick={() => setScreen("home")} aria-label="この作品の表紙へ">
          <img src="/site/hp-renewal/tateito-yokoito-wordmark.png" alt="たて糸♾️よこ糸" />
        </button>
        {screen !== "home" && <button type="button" className="voice-header-action" onClick={() => setScreen("contents")}>一覧を見る</button>}
      </header>

      {screen === "home" && (
        <section className="voice-home" aria-label="Web冊子の表紙">
          <div className="voice-cover">
            <span>WEB BOOK</span>
            <h1>{publication.title || "残された声"}</h1>
            {publication.subtitle && <p>{publication.subtitle}</p>}
            <div className="voice-cover-rule" />
            {publication.subjectName && <small>{publication.subjectName}</small>}
            {publication.footerText && <small>{publication.footerText}</small>}
          </div>
          <div className="voice-home-actions">
            {hasVoices ? (
              <button type="button" className="voice-primary-button" onClick={() => openStory(0)}>最初から聴く</button>
            ) : (
              <button type="button" className="voice-primary-button" onClick={() => openVideo(0)}>最初のビデオを見る</button>
            )}
            {hasVoices && savedProgress && <button type="button" onClick={resumeStory}>前回の続きから <small>{voiceNumber(savedProgress.itemIndex)}{savedProgress.partIndex > 0 && ` ・ ${partLabel(savedProgress.partIndex, items[savedProgress.itemIndex]?.audio?.length || 2)}から再開`}</small></button>}
            <button type="button" onClick={() => setScreen("contents")}>{contentsLabel}</button>
          </div>
        </section>
      )}

      {screen === "contents" && (
        <section className="voice-contents">
          <p className="voice-kicker">VOICE INDEX</p>
          <h1>{contentsLabel}</h1>
          {groupedItems.map((group) => (
            <div className="voice-theme" key={group.title}>
              <h2>{group.title}</h2>
              {group.entries.map(({ item, index }) => (
                <button type="button" className="voice-index-item" key={`${item.order}-${index}`} onClick={() => openStory(index)}>
                  <span className="voice-number">{playedItems.has(index) ? "✓" : voiceNumber(index)}</span>
                  <span><strong>{item.question || "残された声"}</strong>{item.audio.length === 0 && <span className="voice-parts-badge">文章と写真</span>}{item.audio.length > 1 && <span className="voice-parts-badge">語り足しあり・{item.audio.length}つの声</span>}{item.transcript && <small>{item.transcript.slice(0, 70)}{item.transcript.length > 70 ? "…" : ""}</small>}</span>
                  <b aria-hidden="true">›</b>
                </button>
              ))}
            </div>
          ))}
          {videos.length > 0 && (
            <div className="voice-theme voice-video-index">
              <h2>ビデオ</h2>
              {videos.map((video, index) => (
                <button type="button" className="voice-index-item" key={`${video.videoIndex}-${index}`} onClick={() => openVideo(index)}>
                  <span className="voice-number">VIDEO {String(index + 1).padStart(2, "0")}</span>
                  <span><strong>{video.title || "残したビデオ"}</strong>{video.prompt && <small>{video.prompt}</small>}</span>
                  <b aria-hidden="true">›</b>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {screen === "video" && currentVideo && (
        <section className="voice-video-player">
          <p className="voice-kicker">VIDEO {String(currentVideoIndex + 1).padStart(2, "0")}</p>
          <h1>{currentVideo.title || "残したビデオ"}</h1>
          {currentVideo.prompt && <p className="voice-video-prompt">{currentVideo.prompt}</p>}
          <div className="voice-video-frame">
            {videoAssetStatus === "error" ? (
              <div className="voice-asset-error"><p>ビデオをひらけませんでした。</p><button type="button" onClick={() => setAssetRetry((value) => value + 1)}>もう一度試す</button></div>
            ) : currentVideoUrl ? (
              <video
                ref={videoRef}
                src={currentVideoUrl}
                poster={currentVideoPosterUrl || undefined}
                controls
                playsInline
                preload="metadata"
                style={{ filter: videoBrightnessFilter(currentVideo.brightnessPercent) }}
              />
            ) : (
              <p className="voice-asset-loading" aria-live="polite">ビデオを準備しています。</p>
            )}
          </div>
          {currentVideo.hasAudioFallback && !currentVideoAudioUrl && (
            <button type="button" className="voice-audio-only-button" onClick={openVideoAudio} disabled={videoAssetStatus === "loading-audio"}>
              {videoAssetStatus === "loading-audio" ? "音声を準備しています。" : "音声だけで聴く"}
            </button>
          )}
          {currentVideoAudioUrl && <audio className="voice-video-audio" src={currentVideoAudioUrl} controls preload="metadata" />}
          {videoAssetStatus === "error-audio" && <p className="voice-video-audio-error">音声だけの再生をひらけませんでした。</p>}
          {currentVideo.transcript && <article className="voice-transcript"><p className="voice-kicker">WORDS</p><p>{currentVideo.transcript}</p></article>}
          <div className="voice-player-nav">
            <button type="button" onClick={() => setScreen("contents")}>{hasVoices ? "声とビデオの一覧へ" : "ビデオの一覧へ"}</button>
            {currentVideoIndex < videos.length - 1 && <button type="button" onClick={() => openVideo(currentVideoIndex + 1)}>次のビデオへ</button>}
          </div>
        </section>
      )}

      {screen === "player" && currentItem && (
        <section className="voice-player">
          <p className="voice-kicker">{voiceNumber(currentItemIndex)}</p>
          {currentItem.chapterTitle && <p className="voice-player-theme">{currentItem.chapterTitle}</p>}
          <h1>{currentItem.question || "残された声"}</h1>
          {currentPhotoUrls.length > 0 && (
            <div className="voice-photo-strip">
              {currentPhotoUrls.map((photo, index) => <figure key={`${photo.url}-${index}`}><img src={photo.url} alt={photo.caption || "この語りに添えられた写真"} />{photo.caption && <figcaption>{photo.caption}</figcaption>}</figure>)}
            </div>
          )}
          {currentAsset ? <div className="voice-audio-console">
            {currentItem.audio.length > 1 && (
              <div className="voice-parts" aria-label="この問いに残された声">
                <p>この問いには、{currentItem.audio.length}つの声が残されています</p>
                <ol>
                  {currentItem.audio.map((asset, index) => (
                    <li key={asset.assetIndex}>
                      <button type="button" aria-current={index === currentPartIndex ? "true" : undefined} onClick={() => openStory(currentItemIndex, index)}>
                        <span className="voice-part-marker" aria-hidden="true">{index === currentPartIndex ? "●" : "○"}</span>
                        <span className="voice-part-number">{index + 1}/{currentItem.audio.length}</span>
                        <span>{partLabel(index, currentItem.audio.length)}</span>
                        {index === currentPartIndex && <small>{isPlaying ? "再生中" : partTransition ? "再生完了" : "選択中"}</small>}
                      </button>
                    </li>
                  ))}
                </ol>
                <p className="voice-part-status" role="status" aria-live="polite">
                  {partTransition
                    ? `${partTransition.from}を聴き終えました。続いて、${partTransition.to}です。`
                    : `${currentPartIndex + 1}/${currentItem.audio.length}　${partLabel(currentPartIndex, currentItem.audio.length)}`}
                </p>
              </div>
            )}
            <audio ref={audioRef} src={currentAudioUrl || undefined} preload="metadata" onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)} onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)} onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)} onEnded={handleEnded} />
            {assetStatus === "error" ? (
              <div className="voice-asset-error"><p>音声をひらけませんでした。</p><button type="button" onClick={() => setAssetRetry((value) => value + 1)}>もう一度試す</button></div>
            ) : (
              <>
                {assetStatus === "loading" && <p className="voice-asset-loading" aria-live="polite">声を準備しています。</p>}
                <div className="voice-timeline"><input type="range" min="0" max={duration || 0} step="0.1" value={Math.min(currentTime, duration || 0)} onChange={(event) => seekTo(Number(event.target.value))} aria-label="再生位置" disabled={!currentAudioUrl} /><div><span>{formatTime(currentTime)}</span><span>{formatTime(duration)}</span></div></div>
                <div className="voice-transport">
                  <button type="button" onClick={() => moveStory(-1)} disabled={currentItemIndex === 0 && currentPartIndex === 0} aria-label={currentPartIndex > 0 ? "この問いの前の音声" : "前の問い"}>‹</button>
                  <button type="button" onClick={() => seekTo(currentTime - 15)} disabled={!currentAudioUrl} aria-label="15秒戻る">−15</button>
                  <button type="button" className="voice-play-button" onClick={togglePlayback} disabled={!currentAudioUrl} aria-label={partTransition ? "続きの自動再生を止める" : isPlaying ? "一時停止" : "再生"}>{isPlaying || partTransition ? "Ⅱ" : "▶"}</button>
                  <button type="button" onClick={() => seekTo(currentTime + 15)} disabled={!currentAudioUrl} aria-label="15秒進む">+15</button>
                  <button type="button" onClick={() => moveStory(1)} disabled={currentItemIndex === items.length - 1 && currentPartIndex === currentItem.audio.length - 1} aria-label={currentPartIndex < currentItem.audio.length - 1 ? "次の語り足し" : "次の問い"}>›</button>
                </div>
              </>
            )}
          </div> : <p className="voice-text-only-note">この語りには音声がありません。文章と写真でお読みください。</p>}
          {currentItem.transcript && <article className="voice-transcript"><p className="voice-kicker">WORDS</p><p>{currentItem.transcript}</p></article>}
          <div className="voice-player-nav"><button type="button" onClick={() => setScreen("contents")}>声の一覧へ</button>{currentItemIndex < items.length - 1 && <button type="button" onClick={() => openStory(currentItemIndex + 1)}>次の語りへ</button>}</div>
        </section>
      )}

      {screen === "finished" && (
        <section className="voice-finished">
          <img src="/brand-logo-symbol.svg" alt="" />
          <p className="voice-kicker">END OF VOICES</p>
          <h1>声を聴いてくださり、<br />ありがとうございました。</h1>
          <div><button type="button" onClick={() => openStory(0)}>もう一度、最初から</button><button type="button" onClick={() => setScreen("contents")}>声を選ぶ</button><button type="button" onClick={sharePublication}>家族に共有する</button></div>
          <a className="voice-library-link" href="/?library=1">家族の本棚を見る</a>
        </section>
      )}

      <footer className="voice-page-footer"><img src="/brand-logo-symbol.svg" alt="" /><p>声を、本にする。</p></footer>
    </main>
  );
}

function StateScreen({ text }) {
  return <main className="voice-page voice-page-state" aria-live="polite"><img src="/site/hp-renewal/tateito-yokoito-wordmark.png" alt="たて糸♾️よこ糸" /><p>{text}</p></main>;
}

function UnavailableScreen() {
  return <main className="voice-page voice-page-state"><img src="/site/hp-renewal/tateito-yokoito-wordmark.png" alt="たて糸♾️よこ糸" /><h1>この声のページは<br />現在ご利用いただけません。</h1><p>QRコードをもう一度読み取っても表示されない場合は、運営窓口へご連絡ください。</p><a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("声のページについて")}`}>運営へ問い合わせる</a></main>;
}
