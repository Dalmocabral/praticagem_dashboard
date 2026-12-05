
import { Github, Linkedin, Map, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import RadarLoader from './components/RadarLoader';

function App() {
  // Nunca inicializa com dados antigos em cache: sempre aguarda os dados atuais do servidor
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const hasDataRef = useRef(false);

  // Limpa cache antigo de versões anteriores do localStorage
  useEffect(() => {
    try {
      localStorage.removeItem('praticagem_cached_data');
    } catch {
      // Ignora erro de storage
    }
  }, []);

  const fetchData = useCallback(async () => {
    try {
      setIsUpdating(true);
      const response = await fetch(`./data.json?t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error('Sincronizando dados atuais com a Praticagem...');
      }
      const json = await response.json();
      if (json && Array.isArray(json.navios)) {
        hasDataRef.current = true;
        setData(json);
        setError(null);
        setRetryCount(0);
        setLoading(false);
      } else {
        throw new Error('Dados em processamento no servidor...');
      }
    } catch (err) {
      if (!hasDataRef.current) {
        setError(err.message);
        setRetryCount((prev) => prev + 1);
      }
    } finally {
      setIsUpdating(false);
    }
  }, []);

  useEffect(() => {
    fetchData();

    // Se ainda estiver carregando na tela inicial, tenta novamente rápido (a cada 3s)
    // Depois de carregado, atualiza automaticamente a cada 30s
    const intervalMs = loading ? 3000 : 30000;
    const interval = setInterval(fetchData, intervalMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchData();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', fetchData);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', fetchData);
    };
  }, [fetchData, loading]);

  if (loading || !data) {
    return (
      <RadarLoader
        error={error}
        retryCount={retryCount}
        onRetry={fetchData}
      />
    );
  }

  const { navios, barra_info, ultima_atualizacao } = data;

  // Filtra para o terminal 'rio' e navios em 'visita'
  const filteredNavios = navios.filter(n => n.terminal === 'rio' || n.terminal === 'visita');

  // Ordena navios pelo timestamp
  filteredNavios.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  return (
    <div className="dashboard">
      <header className="header">
        <div className="logo">
            <h1>🚢 Praticagem Rio</h1>
            <span className="badge">LIVE</span>
        </div>
        <div className="meta">
          <div className="meta-update-row">
            <p>Última atualização: {ultima_atualizacao}</p>
            <button
              type="button"
              className={`refresh-inline-btn ${isUpdating ? 'spinning' : ''}`}
              onClick={fetchData}
              title="Atualizar dados agora"
            >
              <RefreshCw size={14} />
            </button>
          </div>
          <div className={`status-barra ${barra_info.restrita ? 'restrita' : 'aberta'}`}>
            <span className="icon">{barra_info.restrita ? '🚫' : '✅'}</span>
            <span>{barra_info.mensagem}</span>
          </div>
        </div>
      </header>

      <main className="main-content">
        <div className="table-container">
          <table className="navios-table">
            <thead>
              <tr>
                <th>Data / Hora</th>
                <th>Navio</th>
                <th>Manobra</th>
                <th>Berço</th>
                <th>Calado</th>
                <th className="text-center">Live Traffic</th>
              </tr>
            </thead>
            <tbody>
              {filteredNavios.map((navio, index) => (
                <tr key={index} className={`row-status-${navio.status} row-alerta-${navio.alerta || 'none'}`}>
                  <td className="col-data" data-label="Data / Hora">
                    <div className="data-cell">
                      <span>{navio.data}</span>
                      <span className="dia-semana">{navio.dia_semana}</span>
                      <span className="hora">{navio.hora}</span>
                    </div>
                  </td>
                  <td className="col-navio" data-label="Navio">
                    <div className="navio-info">
                        <img src={navio.icone} alt="" className="navio-icon-sm" onError={(e) => e.target.style.display='none'} />
                        <div className="navio-text">
                            <span className="navio-name">{navio.navio}</span>
                            <span className="navio-type">{navio.tipo_navio}</span>
                            {navio.imo && <span className="navio-imo">IMO: {navio.imo}</span>}
                        </div>
                    </div>
                  </td>
                  <td data-label="Manobra">
                    <span className={`badge-manobra badge-${navio.manobra}`}>
                        {navio.manobra === 'E' ? 'Entrada' : navio.manobra === 'S' ? 'Saída' : 'Mudança'}
                    </span>
                  </td>
                  <td data-label="Berço">
                    <span className="value-text">{navio.beco}</span>
                  </td>
                  <td data-label="Calado">
                    <span className="value-text">{navio.calado}m</span>
                  </td>
                  <td data-label="Live Traffic" className="col-traffic">
                    {navio.imo ? (
                      <a 
                        href={`https://www.marinetraffic.com/en/ais/details/ships/imo:${navio.imo}`} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="traffic-link"
                        title="Ver no MarineTraffic"
                      >
                        <Map size={20} className="map-icon" />
                        <span className="map-text">Ver Mapa</span>
                      </a>
                    ) : (
                      <span className="no-imo">-</span>
                    )}
                  </td>
                </tr>
              ))}
              {filteredNavios.length === 0 && (
                <tr>
                    <td colSpan="6" className="no-data">Nenhuma manobra encontrada para o Terminal Rio.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>

      <footer className="footer">
        <p>Desenvolvido por <strong>Dalmo dos Santos Cabral</strong></p>
        <div className="social-links">
          <a href="https://github.com/Dalmocabral" target="_blank" rel="noopener noreferrer" className="social-btn">
            <Github size={20} />
            <span>GitHub</span>
          </a>
          <a href="https://www.linkedin.com/in/dalmo-cabral-062374131/" target="_blank" rel="noopener noreferrer" className="social-btn">
            <Linkedin size={20} />
            <span>LinkedIn</span>
          </a>
        </div>
      </footer>
    </div>
  );
}

export default App;
