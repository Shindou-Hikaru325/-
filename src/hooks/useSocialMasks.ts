import React, { useEffect, useRef, useState } from 'react';
import * as poseDetection from '@tensorflow-models/pose-detection';
import Matter from 'matter-js';
import Webcam from 'react-webcam';
// @ts-ignore
import PoseWorker from '../workers/poseWorker?worker';

const EMOJIS = ['😊', '👍', '❤️', '🤩', '🔥', '✨', '😂', '🥰', '😎', '🙌'];
const MAX_EMOJIS = 80; // Slightly reduced for better performance and less clutter
const SPAWN_RATE = 10; // Spawn faster to fill the mask
const ATTRACTION_RADIUS = 150;
const SHAKE_VELOCITY_THRESHOLD = 40; // pixels per 100ms (worker interval)
const SHAKE_COOLDOWN = 60; // frames (1 second at 60fps)
const EMOJI_COOLDOWN = 60; // frames
const PREDICT_INTERVAL = 100; // max 10 FPS (100ms per frame)

interface KeypointState {
  x: number;
  y: number;
  shakeCooldown: number;
}

interface EmojiObject {
  body: Matter.Body;
  emoji: string;
  cooldown: number;
  attachedTo?: string;
  offsetX?: number;
  offsetY?: number;
}

export function useSocialMasks(webcamRef: React.RefObject<Webcam | null>, canvasRef: React.RefObject<HTMLCanvasElement | null>) {
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const engineRef = useRef<Matter.Engine | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const requestRef = useRef<number>(0);
  const frameCountRef = useRef(0);
  
  const latestPosesRef = useRef<poseDetection.Pose[]>([]);
  const isPredictingRef = useRef(false);
  const lastPredictTimeRef = useRef(0);
  
  const keypointsStateRef = useRef<Map<string, KeypointState>>(new Map());
  const emojisRef = useRef<EmojiObject[]>([]);

  useEffect(() => {
    let isMounted = true;

    const worker = new PoseWorker();
    workerRef.current = worker;

    worker.onmessage = (e: MessageEvent) => {
      if (!isMounted) return;
      
      if (e.data.type === 'ready') {
        const engine = Matter.Engine.create();
        engine.world.gravity.y = 0.8;
        engineRef.current = engine;
        setIsReady(true);
      } else if (e.data.type === 'poses') {
        const newPoses = e.data.poses as poseDetection.Pose[];
        
        // Calculate velocity and shake detection here (runs at ~10 FPS)
        if (newPoses.length > 0) {
          const pose = newPoses[0];
          const targetKeypoints = pose.keypoints.filter(kp => 
            ['nose', 'left_shoulder', 'right_shoulder', 'left_wrist', 'right_wrist'].includes(kp.name!) && kp.score! > 0.3
          );
          
          targetKeypoints.forEach(kp => {
            const name = kp.name!;
            const state = keypointsStateRef.current.get(name) || { x: kp.x, y: kp.y, shakeCooldown: 0 };
            
            const vx = kp.x - state.x;
            const vy = kp.y - state.y;
            const velocity = Math.sqrt(vx * vx + vy * vy);

            let cooldown = state.shakeCooldown;
            // If movement is fast enough, trigger shake
            if (velocity > SHAKE_VELOCITY_THRESHOLD) {
              cooldown = SHAKE_COOLDOWN;
            }

            keypointsStateRef.current.set(name, {
              x: kp.x,
              y: kp.y,
              shakeCooldown: cooldown,
            });
          });
        }

        latestPosesRef.current = newPoses;
        isPredictingRef.current = false;
      } else if (e.data.type === 'error') {
        setError(e.data.error);
      }
    };

    worker.postMessage({ type: 'init' });

    return () => {
      isMounted = false;
      worker.terminate();
      if (engineRef.current) {
        Matter.Engine.clear(engineRef.current);
      }
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isReady || !webcamRef.current || !canvasRef.current) return;

    const video = webcamRef.current.video;
    const canvas = canvasRef.current;
    if (!video) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const loop = async () => {
      if (video.readyState >= 2 && engineRef.current) {
        const engine = engineRef.current;

        // Ensure canvas matches video intrinsic size
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          
          const width = canvas.width;
          const height = canvas.height;
          
          const oldWalls = engine.world.bodies.filter(b => b.label === 'wall');
          Matter.World.remove(engine.world, oldWalls);
          
          const wallOptions = { isStatic: true, friction: 0, restitution: 0.9, label: 'wall' };
          Matter.World.add(engine.world, [
            Matter.Bodies.rectangle(width / 2, -50, width, 100, wallOptions), // Top
            Matter.Bodies.rectangle(-50, height / 2, 100, height, wallOptions), // Left
            Matter.Bodies.rectangle(width + 50, height / 2, 100, height, wallOptions), // Right
          ]);
        }

        // 1. Pose Detection (Throttled via Web Worker)
        const now = performance.now();
        if (now - lastPredictTimeRef.current > PREDICT_INTERVAL && !isPredictingRef.current) {
          lastPredictTimeRef.current = now;
          isPredictingRef.current = true;
          try {
            const imageBitmap = await createImageBitmap(video);
            workerRef.current?.postMessage({ type: 'predict', imageBitmap }, [imageBitmap]);
          } catch (e) {
            isPredictingRef.current = false;
          }
        }

        // 2. Physics Update (60 FPS)
        frameCountRef.current++;
        
        // Decrement shake cooldowns
        keypointsStateRef.current.forEach((state) => {
          if (state.shakeCooldown > 0) {
            state.shakeCooldown--;
          }
        });

        // Spawn emojis
        if (frameCountRef.current % SPAWN_RATE === 0 && emojisRef.current.length < MAX_EMOJIS) {
          const poses = latestPosesRef.current;
          let spawnedOnPerson = false;

          if (poses.length > 0) {
            const pose = poses[0];
            const targetKeypoints = pose.keypoints.filter(kp => 
              ['nose', 'left_shoulder', 'right_shoulder', 'left_wrist', 'right_wrist'].includes(kp.name!) && kp.score! > 0.3
            );
            
            if (targetKeypoints.length > 0) {
              const randomKp = targetKeypoints[Math.floor(Math.random() * targetKeypoints.length)];
              
              const angle = Math.random() * Math.PI * 2;
              const radius = Math.random() * 60;
              const offsetX = Math.cos(angle) * radius;
              const offsetY = Math.sin(angle) * radius;
              
              const x = randomKp.x + offsetX;
              const y = randomKp.y + offsetY;
              
              const body = Matter.Bodies.circle(x, y, 24, {
                restitution: 0.2,
                friction: 0.1,
                density: 0.5, // Much heavier
                frictionAir: 0.01,
                isSensor: true, // Start as sensor because it's attached
              });
              
              Matter.World.add(engine.world, body);
              emojisRef.current.push({
                body,
                emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)],
                cooldown: 0,
                attachedTo: randomKp.name,
                offsetX: offsetX,
                offsetY: offsetY,
              });
              spawnedOnPerson = true;
            }
          }

          if (!spawnedOnPerson) {
            const x = Math.random() * canvas.width;
            const y = -30; // Spawn from top
            const body = Matter.Bodies.circle(x, y, 24, {
              restitution: 0.2,
              friction: 0.1,
              density: 0.5, // Much heavier
              frictionAir: 0.01,
            });
            
            Matter.World.add(engine.world, body);
            emojisRef.current.push({
              body,
              emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)],
              cooldown: 0,
            });
          }
        }

        // Process Poses and apply forces/attachments
        const poses = latestPosesRef.current;
        if (poses.length > 0) {
          const pose = poses[0];
          const targetKeypoints = pose.keypoints.filter(kp => 
            ['nose', 'left_shoulder', 'right_shoulder', 'left_wrist', 'right_wrist'].includes(kp.name!) && kp.score! > 0.3
          );

          emojisRef.current.forEach(emojiObj => {
            if (emojiObj.cooldown > 0) {
              emojiObj.cooldown--;
              return;
            }

            if (emojiObj.attachedTo) {
              // Emoji is currently stuck to a keypoint
              const kp = targetKeypoints.find(k => k.name === emojiObj.attachedTo);
              const state = kp ? keypointsStateRef.current.get(kp.name!) : null;

              if (kp && state) {
                if (state.shakeCooldown > 0) {
                  // User shook this body part! Detach and explode outward
                  emojiObj.attachedTo = undefined;
                  emojiObj.cooldown = EMOJI_COOLDOWN;
                  Matter.Body.set(emojiObj.body, 'isSensor', false); // Re-enable collisions
                  
                  const angle = Math.random() * Math.PI * 2;
                  const speed = 15 + Math.random() * 15; // 15 to 30 velocity
                  Matter.Body.setVelocity(emojiObj.body, {
                    x: Math.cos(angle) * speed,
                    y: Math.sin(angle) * speed - 10 // Upwards bias
                  });
                } else {
                  // Keep it rigidly stuck to the keypoint
                  const targetX = kp.x + (emojiObj.offsetX || 0);
                  const targetY = kp.y + (emojiObj.offsetY || 0);
                  
                  const dx = targetX - emojiObj.body.position.x;
                  const dy = targetY - emojiObj.body.position.y;
                  
                  // Snap velocity directly to target (creates a rigid stick effect)
                  Matter.Body.setVelocity(emojiObj.body, {
                    x: dx * 0.4,
                    y: dy * 0.4
                  });
                  
                  // Apply anti-gravity so it doesn't sag down
                  Matter.Body.applyForce(emojiObj.body, emojiObj.body.position, {
                    x: 0,
                    y: -engine.world.gravity.y * engine.world.gravity.scale * emojiObj.body.mass
                  });
                }
              } else {
                // Lost tracking of this keypoint, detach
                emojiObj.attachedTo = undefined;
                Matter.Body.set(emojiObj.body, 'isSensor', false);
              }
            } else {
              // Emoji is floating, look for a keypoint to stick to
              let closestKp: poseDetection.Keypoint | null = null;
              let minDistance = Infinity;

              targetKeypoints.forEach(kp => {
                const dx = kp.x - emojiObj.body.position.x;
                const dy = kp.y - emojiObj.body.position.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < minDistance) {
                  minDistance = dist;
                  closestKp = kp;
                }
              });

              if (closestKp && minDistance < ATTRACTION_RADIUS) {
                // Lock onto the keypoint!
                emojiObj.attachedTo = closestKp.name;
                
                // Generate a random offset so emojis form a cluster/mask around the point
                const angle = Math.random() * Math.PI * 2;
                const radius = Math.random() * 60; // 60px spread
                emojiObj.offsetX = Math.cos(angle) * radius;
                emojiObj.offsetY = Math.sin(angle) * radius;
                
                // Make it a sensor so it doesn't collide with other stuck emojis (prevents jitter)
                Matter.Body.set(emojiObj.body, 'isSensor', true);
              }
            }
          });
        }

        Matter.Engine.update(engine, 1000 / 60);

        // 3. Render
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        ctx.font = '48px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // Remove emojis that fell off
        emojisRef.current = emojisRef.current.filter(emojiObj => {
          if (emojiObj.body.position.y > canvas.height + 100) {
            Matter.World.remove(engine.world, emojiObj.body);
            return false;
          }
          
          // Draw
          ctx.save();
          ctx.translate(emojiObj.body.position.x, emojiObj.body.position.y);
          ctx.rotate(emojiObj.body.angle);
          ctx.fillText(emojiObj.emoji, 0, 0);
          ctx.restore();
          
          return true;
        });
      }

      requestRef.current = requestAnimationFrame(loop);
    };

    loop();

    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [isReady]);

  return { isReady, error };
}
