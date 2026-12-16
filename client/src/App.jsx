import { useEffect, useRef, useState } from "react";
import "./App.css";

const API = import.meta.env.VITE_API_URL || "/api";

const FEMALE_VOICE_HINTS =
  /female|woman|zira|samantha|aria|jenny|sonia|hazel|eva|kendra|joanna|tessa|victoria|moira|fiona|serena|susan|sara|kate|amy|emma|olivia|ava/i;

function App() {
  const [stage, setStage] = useState("setup");
  const [sessionId, setSessionId] = useState(null);

  // Audio calibration state
  const [micReady, setMicReady] = useState(false);
  const [micChecking, setMicChecking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micDb, setMicDb] = useState(-60);
  const [micTestActive, setMicTestActive] = useState(false);
  const [micActivity, setMicActivity] = useState(
    "Run a quick audio check to verify microphone input."
  );

  // Camera state
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraHidden, setCameraHidden] = useState(false);

  // Interview session state
  const [messages, setMessages] = useState([]);
  const [answer, setAnswer] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [scratchpad, setScratchpad] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Voice & Speech Recognition state
  const [speakingEnabled, setSpeakingEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voices, setVoices] = useState([]);
  const [selectedVoiceName, setSelectedVoiceName] = useState("");

  // Post-interview report state
  const [summary, setSummary] = useState(null);
  const [expandedMap, setExpandedMap] = useState({ 0: true });

  const recognitionRef = useRef(null);
  const finalTranscriptRef = useRef("");
  const transcriptEndRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const videoRef = useRef(null);
  const micStreamRef = useRef(null);
  const audioContextRef = useRef(null);
  const micAnimationRef = useRef(null);

  // Auto-scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Live session timer
  useEffect(() => {
    if (stage !== "interview") return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [stage]);

  // Load TTS voices
  useEffect(() => {
    const loadVoices = () => {
      if (!("speechSynthesis" in window)) return;

      const availableVoices = window.speechSynthesis.getVoices();
      setVoices(availableVoices);

      setSelectedVoiceName((current) => {
        if (current && availableVoices.some((voice) => voice.name === current)) {
          return current;
        }

        const femaleVoice = availableVoices.find((voice) =>
          FEMALE_VOICE_HINTS.test(voice.name)
        );
        const englishVoice =
          availableVoices.find((voice) => /^en(-|_)/i.test(voice.lang)) ||
          availableVoices[0];

        return (femaleVoice || englishVoice)?.name || "";
      });
    };

    loadVoices();

    if ("speechSynthesis" in window) {
      window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    }

    return () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      }
    };
  }, []);

  // Attach camera stream to video element
  useEffect(() => {
    if (videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraReady, cameraHidden, stage]);

  // Cleanup all media devices on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      window.speechSynthesis?.cancel();
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      if (micAnimationRef.current) cancelAnimationFrame(micAnimationRef.current);
      micStreamRef.current?.getTracks().forEach((track) => track.stop());
      audioContextRef.current?.close().catch(() => {});
    };
  }, []);

  const speak = (text, force = false) => {
    if ((!speakingEnabled && !force) || !("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    const selectedVoice = voices.find(
      (voice) => voice.name === selectedVoiceName
    );

    if (selectedVoice) {
      utterance.voice = selectedVoice;
      utterance.lang = selectedVoice.lang;
    } else {
      utterance.lang = "en-US";
    }

    utterance.rate = 0.96;
    utterance.pitch = 1;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.speak(utterance);
  };

  const stopMicrophoneTest = () => {
    if (micAnimationRef.current) cancelAnimationFrame(micAnimationRef.current);
    micAnimationRef.current = null;
    micStreamRef.current?.getTracks().forEach((track) => track.stop());
    micStreamRef.current = null;
    audioContextRef.current?.close().catch(() => {});
    audioContextRef.current = null;
    setMicTestActive(false);
    setMicLevel(0);
    setMicDb(-60);
    setMicActivity("Microphone test completed.");
  };

  const checkMicrophone = async () => {
    if (micTestActive) {
      stopMicrophoneTest();
      return;
    }

    setMicChecking(true);
    setError("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Microphone testing requires localhost or an HTTPS connection."
        );
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) {
        throw new Error(
          "Live audio-level monitoring is not supported by this browser."
        );
      }

      const audioContext = new AudioContextClass();
      await audioContext.resume();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      micStreamRef.current = stream;
      audioContextRef.current = audioContext;
      setMicReady(true);
      setMicTestActive(true);
      setMicActivity("Listening for microphone input...");

      const samples = new Float32Array(analyser.fftSize);
      const measure = () => {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i += 1) {
          sum += samples[i] * samples[i];
        }
        const rms = Math.sqrt(sum / samples.length);
        const db = rms > 0 ? Math.max(-60, 20 * Math.log10(rms)) : -60;
        const level = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
        setMicDb(db);
        setMicLevel(level);
        setMicActivity(
          db > -45
            ? "Signal detected — microphone level looks good."
            : "Speak normally to verify input signal..."
        );
        micAnimationRef.current = requestAnimationFrame(measure);
      };
      measure();
    } catch (err) {
      setMicReady(false);
      setMicTestActive(false);
      setError(
        err.message ||
          "Could not access the microphone. Check browser permissions and system input settings."
      );
    } finally {
      setMicChecking(false);
    }
  };

  const enableCamera = async () => {
    setCameraLoading(true);
    setCameraError("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is not supported in this browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });

      cameraStreamRef.current = stream;
      setCameraReady(true);
      setCameraHidden(false);
    } catch (err) {
      setCameraReady(false);
      setCameraError(
        err.name === "NotAllowedError"
          ? "Camera permission denied. Allow camera access in browser site settings."
          : err.message || "Could not access the camera."
      );
    } finally {
      setCameraLoading(false);
    }
  };

  const disableCamera = () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraReady(false);
    setCameraHidden(false);
  };

  const startInterview = async () => {
    if (micTestActive) stopMicrophoneTest();
    window.speechSynthesis?.cancel();
    setLoading(true);
    setError("");

    try {
      const sessionResponse = await fetch(`${API}/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const sessionData = await sessionResponse.json();

      if (!sessionResponse.ok || !sessionData.success) {
        throw new Error(sessionData.message || "Could not create session.");
      }

      const newSessionId = sessionData.sessionId;
      setSessionId(newSessionId);

      const chatResponse = await fetch(`${API}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: newSessionId,
          message: "Begin the technical interview.",
        }),
      });

      const chatData = await chatResponse.json();

      if (!chatResponse.ok || !chatData.success) {
        throw new Error(chatData.message || "Could not start interview.");
      }

      const firstMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        text: chatData.reply,
        time: new Date(),
      };

      setMessages([firstMessage]);
      setElapsedSeconds(0);
      setStage("interview");
      enableCamera();
      speak(chatData.reply);
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const submitAnswer = async (event) => {
    event?.preventDefault();

    const message = answer.trim();
    if (!message || !sessionId || loading) return;

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
    }
    setInterimTranscript("");
    setError("");
    setAnswer("");
    setLoading(true);

    const candidateMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text: message,
      time: new Date(),
    };

    setMessages((previous) => [...previous, candidateMessage]);

    try {
      const response = await fetch(`${API}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Could not send answer.");
      }

      const aiMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        text: data.reply,
        time: new Date(),
      };

      setMessages((previous) => [...previous, aiMessage]);
      speak(data.reply);
    } catch (err) {
      setError(err.message || "Your answer could not be processed.");
    } finally {
      setLoading(false);
    }
  };

  const toggleSpeechRecognition = async () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      setInterimTranscript("");
      return;
    }

    if (!SpeechRecognition) {
      setError(
        "Live speech-to-text is not supported by this browser. Use Google Chrome or Microsoft Edge, or type your answer."
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Microphone access requires localhost or HTTPS. Open the app on a secure origin."
      );
      return;
    }

    // Stop AI voice playback so the mic doesn't transcribe the interviewer
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    setError("");

    try {
      const permissionStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      permissionStream.getTracks().forEach((track) => track.stop());
      setMicReady(true);

      finalTranscriptRef.current = "";
      const recognition = new SpeechRecognition();
      recognition.lang = "en-IN";
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setListening(true);
        setInterimTranscript("");
        setError("");
      };

      recognition.onresult = (event) => {
        let newlyFinalizedText = "";
        let currentInterim = "";

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          if (event.results[i].isFinal) {
            newlyFinalizedText += event.results[i][0].transcript;
          } else {
            currentInterim += event.results[i][0].transcript;
          }
        }

        setInterimTranscript(currentInterim);

        if (newlyFinalizedText.trim()) {
          const cleanText = newlyFinalizedText.trim();
          finalTranscriptRef.current += `${
            finalTranscriptRef.current ? " " : ""
          }${cleanText}`;
          setAnswer(
            (current) =>
              `${current.trim()}${current.trim() ? " " : ""}${cleanText}`
          );
          setInterimTranscript("");
        }
      };

      recognition.onerror = (event) => {
        setListening(false);
        setInterimTranscript("");
        const errorMessages = {
          "not-allowed":
            "Microphone permission is blocked. Allow Microphone in your browser's site settings, then reload.",
          "service-not-allowed":
            "Browser blocked its speech recognition service. Try the latest Chrome or Edge.",
          "audio-capture":
            "No microphone was detected. Connect a microphone and check your system input device.",
          network:
            "Speech recognition could not reach the speech service. Check your internet connection.",
          "no-speech":
            "No speech was detected. Ensure your microphone is unmuted and speak clearly.",
          aborted: "Microphone listening was interrupted. Click Speak Answer to resume.",
        };
        setError(
          errorMessages[event.error] ||
            `Speech recognition error (${event.error || "unknown"}). Check microphone permissions.`
        );
      };

      recognition.onend = () => {
        setListening(false);
        setInterimTranscript("");
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      setMicReady(false);
      const errorMessages = {
        NotAllowedError:
          "Microphone permission is blocked. Allow microphone access for localhost in browser settings.",
        NotFoundError:
          "No microphone found. Connect an external mic or enable your built-in microphone.",
        NotReadableError:
          "The microphone is currently busy in another application. Close other apps using it and retry.",
        SecurityError:
          "Microphone access requires localhost or HTTPS.",
      };
      setError(
        errorMessages[err.name] ||
          `Could not start microphone (${err.name || "error"}). ${
            err.message || ""
          }`
      );
    }
  };

  const endInterview = async () => {
    if (!sessionId) return;

    setLoading(true);
    setError("");

    recognitionRef.current?.stop();
    setListening(false);
    setInterimTranscript("");
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    disableCamera();

    try {
      const response = await fetch(`${API}/session/${sessionId}/summary`);
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Could not load report.");
      }

      setSummary(data.summary);
      setExpandedMap({ 0: true });
      setStage("report");
    } catch (err) {
      setError(err.message || "Could not generate report.");
    } finally {
      setLoading(false);
    }
  };

  const formatTime = (date) =>
    date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

  const formatDuration = (totalSec) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const evaluations = summary?.evaluations || [];
  const candidateResponseCount = messages.filter(
    (message) => message.role === "user"
  ).length;

  const toggleAllEvaluations = (expand) => {
    if (!expand) {
      setExpandedMap({});
      return;
    }
    const all = {};
    evaluations.forEach((_, idx) => {
      all[idx] = true;
    });
    setExpandedMap(all);
  };

  const resetInterview = () => {
    disableCamera();
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    setStage("setup");
    setSessionId(null);
    setMessages([]);
    setSummary(null);
    setAnswer("");
    setInterimTranscript("");
    setScratchpad("");
    setError("");
    setMicReady(false);
    setElapsedSeconds(0);
    setExpandedMap({ 0: true });
  };

  return (
    <div className="app-shell">
      {/* Persistent Top Navigation & Telemetry Bar */}
      <header className="top-navbar">
        <div className="navbar-inner">
          <div className="brand-group">
            <div className="brand-text">
              <span className="brand-name">InterviewAssistant</span>
              <span className="brand-badge">TECHNICAL VOICE ASSESSMENT</span>
            </div>
          </div>

          <nav className="stage-stepper" aria-label="Interview progress">
            <div
              className={`step-pill ${stage === "setup" ? "active" : "done"}`}
            >
              <span className="step-num">01</span>
              <span>Calibration</span>
            </div>
            <span className="step-divider" />
            <div
              className={`step-pill ${
                stage === "interview"
                  ? "active"
                  : stage === "report"
                  ? "done"
                  : ""
              }`}
            >
              <span className="step-num">02</span>
              <span>Live Interview</span>
            </div>
            <span className="step-divider" />
            <div className={`step-pill ${stage === "report" ? "active" : ""}`}>
              <span className="step-num">03</span>
              <span>Scorecard</span>
            </div>
          </nav>

          <div className="navbar-telemetry">
            {stage === "interview" ? (
              <>
                <div className="live-pill">
                  <span className="pulse-dot" />
                  <span>REC</span>
                  <span className="mono-value">
                    {formatDuration(elapsedSeconds)}
                  </span>
                </div>
                <button
                  className="button button-danger button-sm"
                  onClick={endInterview}
                  disabled={loading}
                >
                  {loading ? "Generating..." : "End Interview"}
                </button>
              </>
            ) : (
              <span className="env-tag">
                {stage === "setup" ? "PRE-FLIGHT CHECK" : "EVALUATION ARCHIVE"}
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="main-content">
        {error && (
          <div className="error-banner" role="alert">
            <div className="error-content">
              <span className="error-badge">SYSTEM NOTICE</span>
              <span>{error}</span>
            </div>
            <button
              className="error-dismiss"
              onClick={() => setError("")}
              aria-label="Dismiss error"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ==================== STAGE 1: SETUP & CALIBRATION ==================== */}
        {stage === "setup" && (
          <section className="setup-layout">
            <div className="setup-intro">
              <div className="eyebrow-row">
                <span className="accent-bar" />
                <p className="eyebrow">ENVIRONMENT & AUDIO CALIBRATION</p>
              </div>
              <h1>Technical Voice Assessment</h1>
              <p className="intro-description">
                A structured, conversational engineering interview designed to
                evaluate your architectural reasoning, clarity of explanation,
                and real-time problem-solving depth.
              </p>

              <div className="setup-steps-card">
                <div className="detail-row">
                  <span className="detail-number">01</span>
                  <div>
                    <h3>Articulate your reasoning</h3>
                    <p>
                      Explain trade-offs, edge cases, and system behavior in
                      plain language—just like a live peer interview.
                    </p>
                  </div>
                </div>
                <div className="detail-row">
                  <span className="detail-number">02</span>
                  <div>
                    <h3>Adaptive follow-up probing</h3>
                    <p>
                      The AI interviewer listens to your response and asks
                      targeted follow-up questions based on what you say.
                    </p>
                  </div>
                </div>
                <div className="detail-row">
                  <span className="detail-number">03</span>
                  <div>
                    <h3>Question-by-question rubric report</h3>
                    <p>
                      Receive a structured breakdown of scores, strengths, and
                      technical gaps immediately after concluding.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="setup-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">PRE-INTERVIEW CHECKLIST</p>
                  <h2>Hardware & Voice Preferences</h2>
                </div>
                <span className="panel-index">READY CHECK</span>
              </div>

              {/* Microphone calibration block */}
              <div className="calibration-box">
                <div className="equipment-row">
                  <div>
                    <h3>Microphone Input</h3>
                    <p>Verify your browser captures clear speech signal.</p>
                  </div>
                  <span
                    className={`status-badge ${
                      micTestActive
                        ? "testing"
                        : micReady
                        ? "ready"
                        : "neutral"
                    }`}
                  >
                    {micTestActive
                      ? "LIVE TEST"
                      : micReady
                      ? "VERIFIED"
                      : "UNTESTED"}
                  </span>
                </div>

                <div className="mic-meter-panel" aria-live="polite">
                  <div className="mic-meter-heading">
                    <span>{micActivity}</span>
                    <strong className="mono-value">
                      {micTestActive ? `${micDb.toFixed(1)} dBFS` : "— dBFS"}
                    </strong>
                  </div>
                  <div
                    className="mic-meter-track"
                    role="meter"
                    aria-label="Microphone input level"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    aria-valuenow={Math.round(micLevel)}
                  >
                    <div
                      className="mic-meter-fill"
                      style={{ width: `${micLevel}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  className={`button full-width ${
                    micTestActive ? "button-danger-outline" : "button-secondary"
                  }`}
                  onClick={checkMicrophone}
                  disabled={micChecking}
                >
                  {micChecking
                    ? "Initializing Audio..."
                    : micTestActive
                    ? "Stop Microphone Test"
                    : "Test Microphone Input"}
                </button>
              </div>

              {/* Interviewer voice settings */}
              <div className="calibration-box">
                <div className="equipment-row">
                  <div>
                    <h3>Interviewer Voice Synthesis</h3>
                    <p>Spoken audio playback for interviewer questions.</p>
                  </div>
                  <button
                    type="button"
                    className={`pill-toggle ${speakingEnabled ? "on" : "off"}`}
                    onClick={() => {
                      if (speakingEnabled) {
                        window.speechSynthesis?.cancel();
                        setIsSpeaking(false);
                      }
                      setSpeakingEnabled((value) => !value);
                    }}
                  >
                    {speakingEnabled ? "Voice On" : "Muted"}
                  </button>
                </div>

                <div className="voice-controls-grid">
                  <div className="select-wrapper">
                    <label
                      className="voice-select-label"
                      htmlFor="interviewer-voice"
                    >
                      Synthesizer Voice Profile
                    </label>
                    <select
                      id="interviewer-voice"
                      className="voice-select"
                      value={selectedVoiceName}
                      onChange={(event) =>
                        setSelectedVoiceName(event.target.value)
                      }
                      disabled={!voices.length || !speakingEnabled}
                    >
                      {voices.length === 0 && (
                        <option>Loading system voices...</option>
                      )}
                      {voices.map((voice) => (
                        <option
                          key={`${voice.name}-${voice.lang}`}
                          value={voice.name}
                        >
                          {voice.name} ({voice.lang})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    className="button button-secondary preview-voice-btn"
                    disabled={!voices.length || !speakingEnabled}
                    onClick={() =>
                      speak(
                        "Hello, I will be conducting your technical interview today. Whenever you are ready, we can begin.",
                        true
                      )
                    }
                  >
                    {isSpeaking ? "Playing..." : "Preview Voice"}
                  </button>
                </div>
              </div>

              <div className="setup-note">
                <strong>Flexible Input:</strong> You can dictate answers using
                your microphone or type directly into the response console. Your
                camera starts automatically as a local private preview when the
                session opens.
              </div>

              <button
                className="button button-primary full-width start-button"
                onClick={startInterview}
                disabled={loading}
              >
                {loading
                  ? "Initializing Interview Session..."
                  : "Begin Technical Interview"}
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </section>
        )}

        {/* ==================== STAGE 2: LIVE WORKSPACE ==================== */}
        {stage === "interview" && (
          <section className="interview-layout">
            <div className="workspace-grid">
              {/* Left Primary Panel: Assessor + Transcript + Composer */}
              <section className="conversation-panel">
                {/* Active AI Interviewer Status Banner */}
                <div className="assessor-header">
                  <div className="assessor-identity">
                    <div
                      className={`assessor-avatar ${
                        isSpeaking ? "speaking" : loading ? "thinking" : ""
                      }`}
                    >
                      <span>AI</span>
                    </div>
                    <div>
                      <div className="assessor-title-row">
                        <h2>AI Technical Assessor</h2>
                        <span
                          className={`state-chip ${
                            isSpeaking
                              ? "speaking"
                              : loading
                              ? "thinking"
                              : listening
                              ? "listening"
                              : "idle"
                          }`}
                        >
                          {isSpeaking
                            ? "Speaking Question"
                            : loading
                            ? "Evaluating Response"
                            : listening
                            ? "Listening to You"
                            : "Awaiting Response"}
                        </span>
                      </div>
                      <p className="assessor-subtitle">
                        Adaptive Technical Screen • Session{" "}
                        <span className="mono-value">
                          {sessionId?.slice(0, 8) || "ACTIVE"}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="assessor-actions">
                    {/* Live Audio Waveform Bars */}
                    <div
                      className={`waveform ${isSpeaking ? "active" : ""}`}
                      aria-hidden="true"
                    >
                      <span />
                      <span />
                      <span />
                      <span />
                      <span />
                    </div>

                    <button
                      type="button"
                      className={`pill-toggle ${speakingEnabled ? "on" : "off"}`}
                      onClick={() => {
                        if (speakingEnabled) {
                          window.speechSynthesis?.cancel();
                          setIsSpeaking(false);
                        }
                        setSpeakingEnabled((value) => !value);
                      }}
                    >
                      {speakingEnabled ? "Audio On" : "Audio Muted"}
                    </button>
                  </div>
                </div>

                {/* Live Conversation Transcript */}
                <div className="transcript">
                  {messages.map((message) => (
                    <article
                      className={`message ${
                        message.role === "user"
                          ? "candidate-message"
                          : "interviewer-message"
                      }`}
                      key={message.id}
                    >
                      <div className="message-meta">
                        <span className="speaker-tag">
                          {message.role === "assistant"
                            ? "AI INTERVIEWER"
                            : "CANDIDATE (YOU)"}
                        </span>
                        <time className="mono-value">
                          {formatTime(message.time)}
                        </time>
                      </div>
                      <p className="message-body">{message.text}</p>
                    </article>
                  ))}

                  {loading && (
                    <div className="thinking-line">
                      <span className="status-dot" />
                      <span>
                        Assessor is analyzing your explanation and preparing the
                        next prompt...
                      </span>
                    </div>
                  )}
                  <div ref={transcriptEndRef} />
                </div>

                {/* Candidate Response Composer */}
                <form className="answer-composer" onSubmit={submitAnswer}>
                  <div className="composer-header">
                    <label htmlFor="candidate-answer">Your Response</label>
                    {listening && (
                      <span className="live-dictation-badge">
                        <span className="pulse-dot" /> Live Dictation Active
                      </span>
                    )}
                  </div>

                  <div className="textarea-container">
                    <textarea
                      id="candidate-answer"
                      value={answer}
                      onChange={(event) => setAnswer(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          submitAnswer();
                        }
                      }}
                      placeholder="Speak using your microphone or type a clear, structured explanation..."
                      rows={4}
                      disabled={loading}
                    />
                    {interimTranscript && (
                      <div className="interim-preview">
                        <span>Transcribing:</span> {interimTranscript}...
                      </div>
                    )}
                  </div>

                  <div className="composer-footer">
                    <div className="composer-left-actions">
                      <button
                        type="button"
                        className={`button ${
                          listening ? "button-recording" : "button-secondary"
                        }`}
                        onClick={toggleSpeechRecognition}
                        disabled={loading}
                      >
                        <span className="mic-icon" aria-hidden="true">
                          {listening ? "■" : "●"}
                        </span>
                        {listening ? "Stop Dictation" : "Speak Answer"}
                      </button>

                      {answer.trim() && (
                        <button
                          type="button"
                          className="text-clear-btn"
                          onClick={() => {
                            setAnswer("");
                            setInterimTranscript("");
                          }}
                          disabled={loading}
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    <div className="composer-submit">
                      <span className="shortcut-hint">Enter ↵ to submit</span>
                      <button
                        className="button button-primary"
                        type="submit"
                        disabled={!answer.trim() || loading}
                      >
                        Submit Response <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  </div>
                </form>
              </section>

              {/* Right Sidebar: Camera Tile + Scratchpad + Session Telemetry */}
              <aside className="session-sidebar">
                <section className="sidebar-card camera-card">
                  <div className="camera-card-heading">
                    <h3>Candidate Feed</h3>
                    <span
                      className={`camera-live-indicator ${
                        cameraReady ? "active" : ""
                      }`}
                    >
                      {cameraReady ? "LIVE" : "OFFLINE"}
                    </span>
                  </div>

                  <div className="camera-frame">
                    {cameraReady && !cameraHidden ? (
                      <video
                        ref={videoRef}
                        className="camera-video"
                        autoPlay
                        muted
                        playsInline
                      />
                    ) : (
                      <div className="camera-hidden-placeholder">
                        <span className="camera-placeholder-symbol">◉</span>
                        <span>
                          {cameraHidden
                            ? "Preview hidden"
                            : "Camera feed unavailable"}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="camera-controls">
                    <span className="camera-privacy-caption">
                      Local preview only • Not recorded
                    </span>
                    <button
                      type="button"
                      className="text-toggle"
                      onClick={() => setCameraHidden((hidden) => !hidden)}
                      disabled={!cameraReady}
                    >
                      {cameraHidden ? "Show Preview" : "Hide Preview"}
                    </button>
                  </div>
                  {cameraError && (
                    <p className="camera-error">{cameraError}</p>
                  )}
                </section>

                {/* Personal Scratchpad for structuring thoughts */}
                <section className="sidebar-card scratchpad-card">
                  <div className="scratchpad-header">
                    <p className="eyebrow">PERSONAL SCRATCHPAD</p>
                    <span className="scratchpad-hint">Private notes</span>
                  </div>
                  <textarea
                    className="scratchpad-input"
                    value={scratchpad}
                    onChange={(e) => setScratchpad(e.target.value)}
                    placeholder="Jot down key points, complexity (O(n log n)), or architecture bullet points before speaking..."
                    rows={5}
                  />
                </section>

                {/* Telemetry Summary */}
                <section className="sidebar-card">
                  <p className="eyebrow">SESSION TELEMETRY</p>
                  <div className="sidebar-stat">
                    <span>Responses Sent</span>
                    <strong className="mono-value">
                      {candidateResponseCount}
                    </strong>
                  </div>
                  <div className="sidebar-stat">
                    <span>Elapsed Time</span>
                    <strong className="mono-value">
                      {formatDuration(elapsedSeconds)}
                    </strong>
                  </div>
                  <div className="sidebar-stat">
                    <span>Session ID</span>
                    <strong className="mono-value session-id-chip">
                      {sessionId ? `${sessionId.slice(0, 12)}…` : "—"}
                    </strong>
                  </div>
                </section>
              </aside>
            </div>
          </section>
        )}

        {/* ==================== STAGE 3: SCORECARD REPORT ==================== */}
        {stage === "report" && (
          <section className="report-layout">
            <div className="report-hero">
              <div>
                <div className="eyebrow-row">
                  <span className="accent-bar" />
                  <p className="eyebrow">ASSESSMENT COMPLETE</p>
                </div>
                <h1>Candidate Performance Scorecard</h1>
                <p className="report-subtitle">
                  Detailed question-by-question rubric evaluation and technical
                  feedback recorded during session{" "}
                  <span className="mono-value">{sessionId}</span>.
                </p>
              </div>

              <button className="button button-primary" onClick={resetInterview}>
                Start New Session <span aria-hidden="true">→</span>
              </button>
            </div>

            {/* Executive KPI Metrics */}
            <div className="report-overview">
              <div className="report-metric highlight-metric">
                <span className="metric-label">Composite Score</span>
                <div className="metric-value-row">
                  <strong className="mono-value">
                    {summary?.averageScore ?? "—"}
                  </strong>
                  <small className="mono-value">/ 10</small>
                </div>
                {typeof summary?.averageScore === "number" && (
                  <div className="score-bar-track">
                    <div
                      className="score-bar-fill"
                      style={{
                        width: `${Math.min(100, summary.averageScore * 10)}%`,
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="report-metric">
                <span className="metric-label">Questions Evaluated</span>
                <div className="metric-value-row">
                  <strong className="mono-value">
                    {summary?.totalQuestions ?? evaluations.length}
                  </strong>
                </div>
                <span className="metric-sub">Rubric-scored prompts</span>
              </div>

              <div className="report-metric">
                <span className="metric-label">Candidate Responses</span>
                <div className="metric-value-row">
                  <strong className="mono-value">
                    {candidateResponseCount}
                  </strong>
                </div>
                <span className="metric-sub">
                  Duration {formatDuration(elapsedSeconds)}
                </span>
              </div>
            </div>

            {/* Outcome Distribution */}
            <section className="evaluation-section">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">OUTCOME DISTRIBUTION</p>
                  <h2>Evaluation Breakdown</h2>
                </div>
              </div>

              {Object.keys(summary?.statusCounts || {}).length === 0 ? (
                <p className="empty-state">
                  No evaluation status breakdown was returned for this session.
                </p>
              ) : (
                <div className="status-grid">
                  {Object.entries(summary?.statusCounts || {}).map(
                    ([status, count]) => (
                      <div className="status-card" key={status}>
                        <span className="status-name">{status}</span>
                        <strong className="mono-value">{count}</strong>
                      </div>
                    )
                  )}
                </div>
              )}
            </section>

            {/* Question-by-Question Audit */}
            <section className="evaluation-section">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">RUBRIC AUDIT</p>
                  <h2>Question-by-Question Evaluations</h2>
                </div>

                {evaluations.length > 0 && (
                  <div className="expand-controls">
                    <button
                      type="button"
                      className="text-toggle"
                      onClick={() => toggleAllEvaluations(true)}
                    >
                      Expand All
                    </button>
                    <button
                      type="button"
                      className="text-toggle"
                      onClick={() => toggleAllEvaluations(false)}
                    >
                      Collapse All
                    </button>
                  </div>
                )}
              </div>

              {evaluations.length === 0 ? (
                <p className="empty-state">
                  No question evaluations were returned by the backend.
                </p>
              ) : (
                <div className="evaluation-list">
                  {evaluations.map((item, index) => {
                    const expanded = !!expandedMap[index];
                    const scoreNum = Number(item.score);
                    const scoreTier =
                      !Number.isNaN(scoreNum) && scoreNum >= 7.5
                        ? "high"
                        : !Number.isNaN(scoreNum) && scoreNum >= 5
                        ? "mid"
                        : "low";

                    return (
                      <article
                        className={`evaluation-item ${
                          expanded ? "is-expanded" : ""
                        }`}
                        key={index}
                      >
                        <button
                          type="button"
                          className="evaluation-trigger"
                          onClick={() =>
                            setExpandedMap((prev) => ({
                              ...prev,
                              [index]: !prev[index],
                            }))
                          }
                          aria-expanded={expanded}
                        >
                          <div className="evaluation-title">
                            <span className="evaluation-number mono-value">
                              {String(index + 1).padStart(2, "0")}
                            </span>
                            <div>
                              <h3>
                                {item.topic ||
                                  item.question ||
                                  "Interview Question"}
                              </h3>
                              <span className="status-pill">
                                {item.status || "Evaluated"}
                              </span>
                            </div>
                          </div>

                          <div className="evaluation-result">
                            <div className={`score-badge ${scoreTier}`}>
                              <strong className="mono-value">
                                {item.score ?? "—"}
                              </strong>
                              <small className="mono-value">/10</small>
                            </div>
                            <span className="chevron-icon">
                              {expanded ? "−" : "+"}
                            </span>
                          </div>
                        </button>

                        {expanded && (
                          <div className="evaluation-detail">
                            <div className="qa-pair-grid">
                              <div className="detail-block">
                                <h4>Interviewer Prompt</h4>
                                <p>{item.question || "Not available"}</p>
                              </div>
                              <div className="detail-block">
                                <h4>Your Response</h4>
                                <p>
                                  {item.candidateAnswer || "Not available"}
                                </p>
                              </div>
                            </div>

                            {item.technicalAccuracy && (
                              <div className="detail-block">
                                <h4>Technical Accuracy</h4>
                                <p>{item.technicalAccuracy}</p>
                              </div>
                            )}

                            {(item.strengths?.length > 0 ||
                              item.gaps?.length > 0) && (
                              <div className="feedback-columns">
                                {item.strengths?.length > 0 && (
                                  <div className="detail-block strengths-block">
                                    <h4>Demonstrated Strengths</h4>
                                    <ul>
                                      {item.strengths.map((value, i) => (
                                        <li key={i}>{value}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                                {item.gaps?.length > 0 && (
                                  <div className="detail-block gaps-block">
                                    <h4>Areas for Improvement</h4>
                                    <ul>
                                      {item.gaps.map((value, i) => (
                                        <li key={i}>{value}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            )}

                            {item.feedback && (
                              <div className="detail-block summary-feedback-block">
                                <h4>Assessor Notes</h4>
                                <p>{item.feedback}</p>
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </section>
        )}
      </main>

      <footer className="app-footer">
        <div className="footer-inner">
          <span>InterviewAssistant • AI Voice Assessment Environment</span>
          <span className="mono-value">Made By Subhrangshu Chatterjee</span>
        </div>
      </footer>
    </div>
  );
}

export default App;