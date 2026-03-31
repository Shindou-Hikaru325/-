import React, { useRef, useState, useCallback } from 'react';
import Webcam from 'react-webcam';
import { ChatBubbles } from './components/ChatBubbles';
import { useSocialMasks } from './hooks/useSocialMasks';
import { Loader2, CameraOff } from 'lucide-react';

export default function App() {
  const webcamRef = useRef<Webcam>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hasCameraPermission, setHasCameraPermission] = useState<boolean | null>(null);

  const { isReady, error } = useSocialMasks(webcamRef, canvasRef);

  const handleUserMedia = useCallback(() => {
    setHasCameraPermission(true);
  }, []);

  const handleUserMediaError = useCallback(() => {
    setHasCameraPermission(false);
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-900 font-sans text-slate-100">
      {/* Background Webcam */}
      <Webcam
        ref={webcamRef}
        audio={false}
        mirrored={true}
        onUserMedia={handleUserMedia}
        onUserMediaError={handleUserMediaError}
        disablePictureInPicture={true}
        forceScreenshotSourceSize={false}
        imageSmoothing={true}
        screenshotFormat="image/jpeg"
        screenshotQuality={0.92}
        className="absolute inset-0 h-full w-full object-cover"
        videoConstraints={{
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 }
        }}
      />

      {/* Glassmorphism Overlay */}
      <div className="pointer-events-none absolute inset-0 bg-white/10 backdrop-blur-[2px]" />

      {/* Physics Canvas */}
      {/* We mirror the canvas horizontally to match the mirrored webcam */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover z-10"
        style={{ transform: 'scaleX(-1)' }}
      />

      {/* Chat Bubbles Overlay */}
      <ChatBubbles />

      {/* Loading & Error States */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center z-30">
        {hasCameraPermission === null && !error && (
          <div className="flex flex-col items-center gap-4 rounded-2xl bg-black/50 p-8 backdrop-blur-md">
            <Loader2 className="h-10 w-10 animate-spin text-white" />
            <p className="text-lg font-medium">Requesting camera access...</p>
          </div>
        )}

        {hasCameraPermission === false && (
          <div className="flex flex-col items-center gap-4 rounded-2xl bg-black/50 p-8 backdrop-blur-md text-center max-w-md">
            <CameraOff className="h-12 w-12 text-red-400" />
            <h2 className="text-xl font-bold">Camera Access Denied</h2>
            <p className="text-sm text-slate-300">
              Please allow camera access in your browser settings to experience the interactive social masks.
            </p>
          </div>
        )}

        {hasCameraPermission === true && !isReady && !error && (
          <div className="flex flex-col items-center gap-4 rounded-2xl bg-black/50 p-8 backdrop-blur-md">
            <Loader2 className="h-10 w-10 animate-spin text-white" />
            <p className="text-lg font-medium">Loading AI Models...</p>
            <p className="text-xs text-slate-400">This might take a few seconds</p>
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center gap-4 rounded-2xl bg-black/50 p-8 backdrop-blur-md text-center max-w-md">
            <div className="text-red-400 font-bold text-xl">Error</div>
            <p className="text-sm text-slate-300">{error}</p>
          </div>
        )}
      </div>

      {/* Instructions Overlay */}
      {isReady && hasCameraPermission && (
        <div className="pointer-events-none absolute top-8 left-0 right-0 flex justify-center z-40">
          <div className="rounded-full bg-black/40 px-6 py-3 backdrop-blur-md border border-white/10 shadow-xl">
            <p className="text-sm font-medium tracking-wide text-white/90">
              Move around to attract emojis. <span className="font-bold text-white">Shake your head or hands</span> to break free.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
