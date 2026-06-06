// IPTV Cast Receiver
// Vangt LOAD-verzoeken af en speelt MPEG-TS af met mpegts.js,
// in plaats van de standaard CAF-speler (die geen rauwe TS kan).

const context = cast.framework.CastReceiverContext.getInstance();
const playerManager = context.getPlayerManager();
const videoElement = document.getElementById('video');
const loader = document.getElementById('loader');

let player = null; // huidige mpegts.js-instantie

function showLoader(show) {
  loader.classList.toggle('hidden', !show);
}

function destroyPlayer() {
  if (player) {
    try { player.destroy(); } catch (e) { /* negeren */ }
    player = null;
  }
}

// Verberg de loader zodra er beeld is.
videoElement.addEventListener('canplay', () => showLoader(false));

// --- LOAD afvangen: speel met mpegts.js ---
playerManager.setMessageInterceptor(
  cast.framework.messages.MessageType.LOAD,
  (loadRequest) => {
    const media = loadRequest.media || {};
    const url = media.contentUrl || media.contentId || media.entity;

    showLoader(true);

    return new Promise((resolve) => {
      destroyPlayer();

      if (!url || !window.mpegts || !mpegts.getFeatureList().mseLivePlayback) {
        const err = new cast.framework.messages.ErrorData(
          cast.framework.messages.ErrorType.LOAD_FAILED
        );
        err.reason = cast.framework.messages.ErrorReason.GENERIC_LOAD_ERROR;
        return resolve(err);
      }

      player = mpegts.createPlayer(
        { type: 'mpegts', isLive: true, url: url },
        { enableWorker: true, liveBufferLatencyChasing: true }
      );

      player.attachMediaElement(videoElement);

      // Slaagt het afspelen, los het verzoek dan succesvol op.
      const onCanPlay = () => {
        videoElement.removeEventListener('canplay', onCanPlay);
        resolve(loadRequest);
      };
      videoElement.addEventListener('canplay', onCanPlay);

      // Fout in de stream -> meld laadfout terug aan de afzender.
      player.on(mpegts.Events.ERROR, () => {
        const err = new cast.framework.messages.ErrorData(
          cast.framework.messages.ErrorType.LOAD_FAILED
        );
        err.reason = cast.framework.messages.ErrorReason.GENERIC_LOAD_ERROR;
        destroyPlayer();
        showLoader(false);
        resolve(err);
      });

      player.load();
      videoElement.play().catch(() => { /* autoplay-blokkade negeren */ });
    });
  }
);

// --- Play / pauze afvangen zodat afstandsbediening & Google Home werken ---
function setPlayback(shouldPlay) {
  return (message) => {
    if (shouldPlay) {
      videoElement.play().catch(() => {});
    } else {
      videoElement.pause();
    }
    playerManager.broadcastStatus(true);
    return message;
  };
}

playerManager.setMessageInterceptor(cast.framework.messages.MessageType.PLAY, setPlayback(true));
playerManager.setMessageInterceptor(cast.framework.messages.MessageType.PAUSE, setPlayback(false));

// --- CAF starten met de juiste opties voor een eigen speler ---
const options = new cast.framework.CastReceiverOptions();
options.skipPlayersLoad = true;       // standaardspelers niet inladen, we gebruiken mpegts.js
options.disableIdleTimeout = true;    // niet automatisch afsluiten bij een live stream
options.supportedCommands = cast.framework.messages.Command.ALL_BASIC_MEDIA;

// Zet dit aan tijdens debuggen om logs in de Cast-console te zien:
// context.setLoggerLevel(cast.framework.LoggerLevel.DEBUG);

context.start(options);
