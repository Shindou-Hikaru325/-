import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';

const PHRASES = [
  "Looking great! 😍",
  "Perfect! ✨",
  "Goals 🙌",
  "So true 💯",
  "Love this ❤️",
  "Amazing! 🌟",
  "Vibes ✨",
  "Iconic 💅",
  "Living for this 🤩",
  "Flawless 💎"
];

interface Bubble {
  id: number;
  text: string;
  x: number;
  delay: number;
}

export function ChatBubbles() {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);

  useEffect(() => {
    let idCounter = 0;
    const interval = setInterval(() => {
      if (Math.random() > 0.3) {
        const newBubble: Bubble = {
          id: idCounter++,
          text: PHRASES[Math.floor(Math.random() * PHRASES.length)],
          x: Math.random() * 80 + 10, // 10% to 90% width
          delay: Math.random() * 0.5,
        };
        setBubbles((prev) => [...prev, newBubble]);

        // Remove after 6 seconds
        setTimeout(() => {
          setBubbles((prev) => prev.filter((b) => b.id !== newBubble.id));
        }, 6000);
      }
    }, 2000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
      <AnimatePresence>
        {bubbles.map((bubble) => (
          <motion.div
            key={bubble.id}
            initial={{ opacity: 0, y: 100, scale: 0.8 }}
            animate={{ opacity: 1, y: -100, scale: 1 }}
            exit={{ opacity: 0, y: -200, scale: 0.8 }}
            transition={{ duration: 4, delay: bubble.delay, ease: "easeOut" }}
            className="absolute bottom-10 rounded-2xl bg-white/60 px-4 py-2 text-sm font-medium text-slate-800 shadow-lg backdrop-blur-md border border-white/40"
            style={{ left: `${bubble.x}%` }}
          >
            {bubble.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
