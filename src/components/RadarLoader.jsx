import { Anchor, Compass, Radio, RefreshCw, Ship, Volume2, VolumeX, Waves } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const RADAR_TARGETS = [
  {
    id: 'tecont',
    label: 'TECONT Prolong',
    sector: 'Setor Norte • Terminal Rio',
    info: 'Berços TECONT 1–5 e Prolongamento. Monitoramento de entradas e saídas.',
    x: 68,
    y: 28,
    color: '#22c55e',
  },
  {
    id: 'barra',
    label: 'Barra Grande',
    sector: 'Acesso Baía de Guanabara',
    info: 'Verificação contínua de restrições de calado e condições de barra.',
    x: 34,
    y: 74,
    color: '#3b82f6',
  },
  {
    id: 'canal',
    label: 'Canal Varrido',
    sector: 'Canal Principal • Acesso',
    info: 'Checagem de janelas de navegação e conflitos entre terminais.',
    x: 74,
    y: 66,
    color: '#f59e0b',
  },
  {
    id: 'visita',
    label: 'Fundeadouro / Visita',
    sector: 'Área de Fundeio',
    info: 'Navios aguardando atracação ou inspeção com destino ao Terminal Rio.',
    x: 26,
    y: 34,
    color: '#a855f7',
  },
];

const SYNC_STEPS = [
  { id: 1, label: 'Conectando ao servidor em nuvem', minSec: 0 },
  { id: 2, label: 'Coletando manobras na Praticagem RJ', minSec: 1.2 },
  { id: 3, label: 'Validando status da barra e berços', minSec: 2.8 },
];

export default function RadarLoader({ error, onRetry, retryCount }) {
  const [elapsed, setElapsed] = useState(0);
  const [pings, setPings] = useState(1);
  const [waves, setWaves] = useState([{ id: 1, x: 50, y: 50 }]);
  const [selectedTarget, setSelectedTarget] = useState(RADAR_TARGETS[0]);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const audioCtxRef = useRef(null);

  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsed((Date.now() - start) / 1000);
    }, 100);
    return () => clearInterval(timer);
  }, []);

  const playSonarSound = () => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.35);

      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.42);
    } catch {
      // Ignora bloqueios de áudio do navegador
    }
  };

  const triggerSonarPing = (x = 50, y = 50, targetToSelect = null) => {
    const id = Date.now() + Math.random();
    setPings((prev) => prev + 1);
    setWaves((prev) => [...prev.slice(-4), { id, x, y }]);
    if (targetToSelect) {
      setSelectedTarget(targetToSelect);
    }
    playSonarSound();
  };

  const handleRadarClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    triggerSonarPing(x, y);
  };

  const handleTargetClick = (e, target) => {
    e.stopPropagation();
    triggerSonarPing(target.x, target.y, target);
  };

  const activeStepIndex = SYNC_STEPS.reduce(
    (acc, step, idx) => (elapsed >= step.minSec ? idx : acc),
    0
  );

  // Progresso suave até 92% enquanto aguarda o JSON real
  const progressPercent = Math.min(92, Math.round(18 + (1 - Math.exp(-elapsed / 4.5)) * 74));

  return (
    <div className="radar-loader-screen">
      <div className="radar-loader-card">
        <div className="radar-loader-top">
          <div className="radar-brand">
            <Ship size={22} className="radar-brand-icon" />
            <span>Praticagem Rio</span>
            <span className="badge">LIVE</span>
          </div>
          <button
            type="button"
            className={`radar-sound-btn ${soundEnabled ? 'active' : ''}`}
            onClick={() => setSoundEnabled((prev) => !prev)}
            title={soundEnabled ? 'Desativar som do sonar' : 'Ativar som do sonar'}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            <span>{soundEnabled ? 'Sonar ON' : 'Sonar OFF'}</span>
          </button>
        </div>

        <p className="radar-subtitle">
          Buscando manobras atualizadas em tempo real. Toque no radar ou nos navios para interagir.
        </p>

        <div className="radar-stage">
          <div
            className="radar-disc"
            onClick={handleRadarClick}
            role="button"
            tabIndex={0}
            aria-label="Radar marítimo interativo - clique para emitir sonar"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                triggerSonarPing(50, 50);
              }
            }}
          >
            <div className="radar-ring ring-1" />
            <div className="radar-ring ring-2" />
            <div className="radar-ring ring-3" />
            <div className="radar-axis axis-x" />
            <div className="radar-axis axis-y" />
            <div className="radar-sweep" />

            {waves.map((wave) => (
              <span
                key={wave.id}
                className="radar-ping-wave"
                style={{ left: `${wave.x}%`, top: `${wave.y}%` }}
              />
            ))}

            {RADAR_TARGETS.map((target) => {
              const isSelected = selectedTarget.id === target.id;
              return (
                <button
                  key={target.id}
                  type="button"
                  className={`radar-blip ${isSelected ? 'selected' : ''}`}
                  style={{
                    left: `${target.x}%`,
                    top: `${target.y}%`,
                    '--blip-color': target.color,
                  }}
                  onClick={(e) => handleTargetClick(e, target)}
                  title={target.label}
                >
                  <span className="radar-blip-dot" />
                  <span className="radar-blip-tag">{target.label}</span>
                </button>
              );
            })}

            <div className="radar-center-hub">
              <Compass size={16} />
            </div>
          </div>

          <div className="radar-controls-row">
            <button
              type="button"
              className="radar-ping-btn"
              onClick={() => triggerSonarPing(50, 50)}
            >
              <Radio size={15} />
              <span>Emitir Pulsar</span>
              <span className="ping-counter">{pings}</span>
            </button>
            <span className="radar-timer">
              <Waves size={14} />
              {elapsed.toFixed(1)}s
            </span>
          </div>
        </div>

        <div className="radar-telemetry-box">
          <div className="telemetry-header">
            <Anchor size={15} style={{ color: selectedTarget.color }} />
            <strong>{selectedTarget.label}</strong>
            <span className="telemetry-sector">{selectedTarget.sector}</span>
          </div>
          <p className="telemetry-desc">{selectedTarget.info}</p>
        </div>

        <div className="sync-progress-section">
          <div className="sync-progress-bar-track">
            <div
              className="sync-progress-bar-fill"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="sync-steps-list">
            {SYNC_STEPS.map((step, idx) => {
              const isDone = idx < activeStepIndex;
              const isActive = idx === activeStepIndex;
              return (
                <div
                  key={step.id}
                  className={`sync-step ${isDone ? 'done' : ''} ${isActive ? 'active' : ''}`}
                >
                  <span className="sync-step-indicator" />
                  <span>{step.label}</span>
                </div>
              );
            })}
          </div>

          {elapsed >= 4.5 && !error && (
            <div className="wake-notice">
              Acordando servidor na nuvem e sincronizando dados atuais...
            </div>
          )}

          {error && (
            <div className="sync-retry-box">
              <span>{error} {retryCount > 0 ? `(tentativa ${retryCount + 1})` : ''}</span>
              <button type="button" className="retry-now-btn" onClick={onRetry}>
                <RefreshCw size={14} />
                <span>Tentar agora</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
