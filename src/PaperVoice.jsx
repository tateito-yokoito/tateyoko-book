import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Pause, SkipBack, SkipForward, RotateCcw, RotateCw, X } from "lucide-react";
import WebBookAudioPlayer from "./WebBookAudioPlayer.jsx";
const clock = seconds => Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");

export function VoiceButton({ title, playing, onClick }) {
  return <button type="button" className="paper-voice-play" aria-label={title + (playing ? "を一時停止" : "を再生")} onClick={onClick}>
    {playing ? <Pause size={17} fill="currentColor"/> : <Play size={17} fill="currentColor"/>}
  </button>;
}

export function PaperVoice({ queue, index, player, host, resolve, continuous, setContinuous, choose, close, setPlaying }) {
  const [mobile, setMobile] = useState(() => window.matchMedia("(max-width: 1039px)").matches);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1039px)");
    const resize = () => setMobile(query.matches);
    query.addEventListener("change", resize);
    return () => query.removeEventListener("change", resize);
  }, []);
  const current = queue[index];
  const move = delta => choose(queue[index + delta].id, continuous);
  const controls = ({ playing, toggle, busy, error, position, duration, seek, part }) =>
    <section className="paper-voice" aria-label="語りの再生">
      <div className="paper-voice-line">
        <strong title={current.title} aria-live="polite">{current.title}</strong>
        <button type="button" aria-label="再生を終了" onClick={close}><X size={18}/></button>
      </div>
      {error ? <div role="alert">{error}</div> : busy ? <div role="status">音声を読み込んでいます…</div> :
        <div className="paper-voice-line">
          {current.audio.length > 1 && <span>録音 {part+1}/{current.audio.length}</span>}
          {clock(position)}
          <input type="range" aria-label="音声の再生位置" min="0" max={duration || 1} step=".1"
            disabled={!duration} value={Math.min(position, duration || 1)} onChange={e => seek(+e.target.value)}/>
          {duration ? clock(duration) : "—"}
        </div>}
      <div className="paper-voice-line paper-voice-actions">
        <button type="button" aria-label="前の語り" disabled={!index} onClick={() => move(-1)}><SkipBack size={18}/></button>
        <button type="button" aria-label="10秒戻る" disabled={!duration || busy || !!error} onClick={() => seek(Math.max(0, position-10))}><RotateCcw size={15}/>10</button>
        <button type="button" className="paper-voice-main" aria-label={error ? "再試行" : playing ? "一時停止" : "再生"} disabled={busy} onClick={toggle}>
          {error ? "再試行" : playing ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor"/>}
        </button>
        <button type="button" aria-label="10秒進む" disabled={!duration || busy || !!error} onClick={() => seek(Math.min(duration, position+10))}>10<RotateCw size={15}/></button>
        <button type="button" aria-label="次の語り" disabled={index === queue.length-1} onClick={() => move(1)}><SkipForward size={18}/></button>
      </div>
      <div className="paper-voice-line">
        <label>速度 <select aria-label="再生速度" value={speed} onChange={e => setSpeed(+e.target.value)}>
          {[.75,1,1.25,1.5].map(rate => <option key={rate} value={rate}>{rate}倍</option>)}
        </select></label>
        <label><input type="checkbox" checked={continuous} onChange={e => setContinuous(e.target.checked)}/> 連続再生</label>
      </div>
    </section>;
  return <WebBookAudioPlayer ref={player} queueKey={current.id} audio={current.audio} speed={speed}
    resolve={part => resolve(current.audio[part].path)}
    onPlayingChange={setPlaying} onFinished={() => continuous && index+1 < queue.length ? move(1) : close()}
    renderControls={state => mobile ? controls(state) : host && createPortal(controls(state), host)}/>;
}
