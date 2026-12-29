/* ══════ The Landing Experience feature starts here ══════ */
"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { ArrowDown, ArrowDownLeft, ArrowUpRight, AudioLines, Check, CheckCheck, Fingerprint, Loader2, LockKeyhole, Mail, Menu, MessageCircle, Minus, Plus, Radio, Send, ShieldCheck, SlidersHorizontal, Star, ThumbsDown, ThumbsUp, X, Zap } from "lucide-react";
import { createSupabaseBrowserClient } from "@/database/supabase/browser";
import { isSupabaseConfigured } from "@/config/supabase";
import LandingDashboard from "./landing-dashboard";
import { TopNoticeStrip } from "./top-notice-strip";
import s from "./landing-experience.module.css";

function StrikeMark({ className = "" }: { className?: string }) {
  return <svg className={className} width="28" height="32" viewBox="0 0 28 32" fill="none" aria-hidden="true"><path d="M15 1H26L17.5 12H27L9 31L12 19H1L15 1Z" fill="currentColor" /></svg>;
}

function Brand() {
  return <Link className={s.brand} href="/" aria-label="Strike home"><StrikeMark /><span>strike<span className={s.brandDot}>.</span></span></Link>;
}

function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduceMotion = useReducedMotion();
  return <motion.div className={className} initial={reduceMotion ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -40px 0px" }} transition={{ duration: 0.65, delay, ease: [0.22, 1, 0.36, 1] }}>{children}</motion.div>;
}

function SignalSculpture({ paused }: { paused: boolean }) {
  const scene = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const tiltX = useSpring(y, { stiffness: 70, damping: 22 });
  const tiltY = useSpring(x, { stiffness: 70, damping: 22 });
  const { scrollYProgress } = useScroll({ target: scene, offset: ["start start", "end start"] });
  const scrollRotate = useTransform(scrollYProgress, [0, 1], [-28, 15]);
  const scrollY = useTransform(scrollYProgress, [0, 1], [0, 100]);
  // Set data-paused="true" only when paused to prevent SSR/client hydration mismatch (useReducedMotion returns null on SSR)
  return (
    <div ref={scene} className={s.signalScene} data-paused={paused ? "true" : undefined} onPointerMove={(event) => {
      if (paused || reduced || event.pointerType !== "mouse") return;
      const rect = event.currentTarget.getBoundingClientRect();
      x.set(((event.clientX - rect.left) / rect.width - 0.5) * 22);
      y.set(-((event.clientY - rect.top) / rect.height - 0.5) * 18);
    }} onPointerLeave={() => { x.set(0); y.set(0); }} aria-label="A dimensional lime signal loop turns scattered email into one clear priority">
      <div className={s.sceneGrid} aria-hidden="true" />
      <div className={s.orbitLine} aria-hidden="true" />
      <span className={s.sceneCoordinate}>S / 01 — SIGNAL ENGINE</span>
      <span className={s.scenePlus} aria-hidden="true">+</span>
      <div className={s.sculptureShadow} aria-hidden="true" />
      <motion.div className={s.sculptureParallax} style={paused || reduced ? undefined : { rotateX: tiltX, rotateY: tiltY, y: scrollY }} aria-hidden="true">
        <motion.div className={s.sculpture} style={{ rotateZ: paused || reduced ? -28 : scrollRotate }}>
          <div className={s.sculptureFloat}>
            {Array.from({ length: 44 }, (_, i) => <div key={i} className={`${s.loopLayer} ${i === 43 ? s.loopFace : ""}`} style={{ transform: `translateZ(${i * 1.25}px)`, borderColor: i === 43 ? undefined : `hsl(${82 + i * 0.12} ${49 + i * 0.65}% ${37 + i * 0.6}%)` }} />)}
            <div className={s.core}><StrikeMark /><span>intelligence, in the loop</span></div>
          </div>
        </motion.div>
      </motion.div>
      <div className={`${s.floatingEmail} ${s.noiseEmail}`} aria-hidden="true"><span className={s.emailIcon}><Mail size={17} /></span><div><span>Inbox, a moment ago</span><strong>Just following up…</strong><div className={s.emailSkeleton}><i /><i /></div></div><span className={s.emailCount}>+24</span></div>
      <div className={`${s.floatingEmail} ${s.signalEmail}`} aria-hidden="true"><div className={s.signalEmailTop}><span><i /> THE ONE THAT MATTERS</span><ArrowUpRight size={15} /></div><strong>The contract is ready.<br />Your signature is all it needs.</strong><div className={s.signalEmailBottom}><span className={s.personAvatar}>JL</span><span>Jamie Lee <span>· Just now</span></span><span className={s.priorityBadge}>Priority</span></div></div>
      <div className={s.sceneCaption}><span className={s.signalDot} /> A little intelligence. A lot of headspace.</div>
    </div>
  );
}

const journey = [
  { number: "01", label: "CONNECT", title: <>Your inbox.<br />Same as ever.</>, description: "Connect your Gmail and keep working the way you do. Strike quietly watches for new messages in the background.", detail: "Gmail in. Nothing new to manage.", icon: Mail },
  { number: "02", label: "DISTILL", title: <>The signal.<br />Without the noise.</>, description: "Deadlines. Decisions. People counting on you. Strike reads the context and brings the emails that need your attention to the surface.", detail: "Priority is about context, not keywords.", icon: SlidersHorizontal },
  { number: "03", label: "DELIVER", title: <>A brief.<br />Then back to life.</>, description: "Get the important details and your next move, delivered to WhatsApp as a text or voice brief. Stay informed, even when you’re away from your desk.", detail: "Your next move, wherever you are.", icon: MessageCircle },
];

function Journey({ paused }: { paused: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.45", "end 0.7"] });
  useMotionValueEvent(scrollYProgress, "change", (value) => {
    if (paused || reduced || window.matchMedia("(max-width: 600px)").matches) return;
    setStep(Math.min(2, Math.floor(value * 3)));
  });
  const rotate = useTransform(scrollYProgress, [0, 0.5, 1], [-8, 4, -3]);
  return <section id="how-it-works" className={s.journeySection}>
    <div className={s.sectionTop}><span className={s.eyebrow}>A SMALL SHIFT. A DIFFERENT DAY.</span><span className={s.sectionIndex}>02 / THE FLOW</span></div>
    <div className={s.journeyGrid} ref={ref}>
      <div className={s.journeyCopy}>{journey.map((item, index) => <div className={s.journeyStep} key={item.number} id={`flow-${item.number}`}><Reveal><div className={s.stepLabel}><span>{item.number}</span>{item.label}</div><h2>{item.title}</h2><p>{item.description}</p><div className={s.stepDetail}><item.icon size={16} />{item.detail}</div><div className={s.stepProgress} aria-hidden="true">{journey.map((_, dot) => <i key={dot} className={index === dot ? s.currentProgress : ""} />)}</div></Reveal></div>)}</div>
      <div className={s.journeyVisual}><div className={s.journeyVisualSticky}>
        <div className={s.phoneOrbit} aria-hidden="true" />
        <motion.div className={s.phone} style={paused || reduced ? undefined : { rotateZ: rotate }}>
          <div className={s.phoneCamera} aria-hidden="true" /><div className={s.phoneStatus}><strong>9:41</strong><span>● ▰</span></div>
          <div className={s.phoneAppHeader}><span className={s.phoneBrand}><StrikeMark /></span><div><strong>Strike</strong><span>Your inbox, distilled.</span></div><ShieldCheck size={17} /></div>
          <div className={s.phoneContent}><div className={s.phoneDate}>A BETTER KIND OF NOTIFICATION</div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={step} initial={{ opacity: 0, y: paused || reduced ? 0 : 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: paused || reduced ? 0 : -8 }} transition={{ duration: 0.25 }}>
                {step === 0 ? <><div className={s.phoneMessage}><span className={s.phoneMessageLabel}><Mail size={14} /> GMAIL CONNECTED</span><h3>A lighter inbox<br />starts here.</h3><p>You’re connected. We’ll take it from here.</p><div className={s.connectedAccount}><span>J</span><div><strong>jamie@studio.co</strong><small>Watching for what matters</small></div><Check size={16} /></div></div><div className={s.incomingMail}><Mail size={15} /><span>New project proposal</span><span>now</span></div><div className={s.incomingMail}><Mail size={15} /><span>Your weekly roundup</span><span>now</span></div><div className={s.incomingMail}><Mail size={15} /><span>Contract ready to sign</span><span>now</span></div></> : step === 1 ? <><div className={s.phoneMessage}><span className={s.phoneMessageLabel}><Radio size={14} /> SIGNAL FOUND</span><h3>One decision.<br />Worth your time.</h3><p>We found a deadline in your latest messages.</p><div className={s.contextTags}><span>Key client</span><span>Due today</span><span>Signature needed</span></div></div><div className={s.priorityMessage}><span><Zap size={14} /> HIGH PRIORITY</span><strong>Contract ready to sign</strong><p>From Jamie Lee · Northstar</p><div className={s.scoreTrack}><i /></div><small>Needs your attention</small></div><div className={s.quietMessage}><Check size={14} /> The newsletter can wait.</div></> : <><div className={s.phoneMessage}><span className={s.phoneMessageLabel}><MessageCircle size={14} /> YOUR MORNING BRIEF</span><h3>Here’s your<br />next move.</h3><p>Jamie sent the final Northstar contract. The terms are approved — just your signature left.</p><div className={s.phoneAction}><span>01</span><div><strong>Sign the Northstar contract</strong><small>Before 4:00 PM today</small></div></div><span className={s.deliveredTime}>9:41 <CheckCheck size={13} /></span></div><div className={s.voiceNote} aria-hidden="true"><span><AudioLines size={20} /></span><div className={s.waveform}>{Array.from({ length: 27 }, (_, i) => <i key={i} style={{ height: `${8 + ((i * 17 + 5) % 24)}px`, animationDelay: `${i * 0.06}s` }} />)}</div><span>0:18</span></div><div className={s.quietMessage}><CheckCheck size={14} /> Delivered to your WhatsApp.</div></>}
              </motion.div>
            </AnimatePresence>
          </div><div className={s.phoneHomeBar} />
        </motion.div>
        <span className={s.phoneSample}>ILLUSTRATIVE PREVIEW</span>
        <div className={s.journeyStepControls} aria-label="Preview each step">{journey.map((item, i) => <button key={i} type="button" aria-label={`Preview step ${i + 1}: ${item.label.toLowerCase()}`} aria-pressed={step === i} onClick={() => setStep(i)}>{item.number}</button>)}</div>
      </div></div>
    </div>
  </section>;
}

const faqs = [
  { question: "What does Strike actually do?", answer: "Strike connects to your Gmail, evaluates incoming email for urgency and relevance, and turns important messages into summaries with clear action items. Those briefs can be delivered to your WhatsApp as text or voice, so you can stay informed without living in your inbox." },
  { question: "Do I need to change how I use email?", answer: "No. You keep your Gmail address, inbox, and existing workflow. Strike works alongside them. You can review processed messages and adjust your delivery preferences from your Strike dashboard." },
  { question: "Can I choose what reaches my WhatsApp?", answer: "Yes. Your dashboard includes delivery preferences and an urgency threshold, so you can decide which messages deserve a notification. You can review and adjust these settings as your priorities change." },
  { question: "How is my email data handled?", answer: "Strike uses Google OAuth to connect your account without asking for your Gmail password. Message content is processed to classify and summarize email, including through AI service providers. You can disconnect your account from the dashboard. Our privacy policy explains what is collected, how it is used, and how to request deletion." },
  { question: "Is the dashboard on this page my real inbox?", answer: "It’s an interactive example with fictional emails. Feel free to search, switch views, listen to a sample brief, and mark messages done. To use Strike with your own email, create an account and connect Gmail from your dashboard." },
];

const QUICK_FEEDBACK_CHIPS = [
  "Love the WhatsApp email summaries",
  "Clean and easy dashboard",
  "Spam filtering saves me time",
  "Setup was quick and smooth",
  "Would love more email providers",
  "Found a small issue",
] as const;

const STAR_LABELS: Record<number, string> = {
  1: "Needs work",
  2: "Fair",
  3: "Good",
  4: "Great",
  5: "Loved it",
};

function LandingFeedbackSection({ prefilledEmail }: { prefilledEmail: string | null }) {
  const [fbEmail, setFbEmail] = useState(prefilledEmail || "");
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [sentiment, setSentiment] = useState<"good" | "fine" | "bad">("good");
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (prefilledEmail && !fbEmail) {
      setFbEmail(prefilledEmail);
    }
  }, [prefilledEmail, fbEmail]);

  function handle_chip_click(chip: string) {
    setSelectedChips((prev) => {
      const exists = prev.includes(chip);
      const next = exists ? prev.filter((c) => c !== chip) : [...prev, chip];
      setDescription((curr) => {
        if (exists) {
          return curr
            .replace(new RegExp(`(^|\\n|\\s*•\\s*)${chip.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "g"), "")
            .trim();
        }
        return curr.trim() ? `${curr.trim()}\n• ${chip}` : `• ${chip}`;
      });
      return next;
    });
  }

  async function handle_feedback_submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatus(null);
    try {
      const res = await fetch("/api/v1/notices/active", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: fbEmail.trim(),
          rating,
          sentiment,
          tags: selectedChips,
          message: description.trim(),
        }),
      });
      const data = (await res.json()) as { success?: boolean; message?: string; error?: string };
      if (res.ok && data.success) {
        setStatus({ kind: "ok", text: data.message || "Thank you! Your feedback has been received." });
        setDescription("");
        setSelectedChips([]);
      } else {
        setStatus({ kind: "err", text: data.error || "Could not send feedback right now." });
      }
    } catch {
      setStatus({ kind: "err", text: "Network error while sending feedback. Please try again." });
    } finally {
      setSubmitting(false);
    }
  }

  const activeStars = hoverRating || rating;

  return (
    <section
      id="feedback"
      style={{
        maxWidth: 1120,
        margin: "0 auto",
        padding: "56px 24px 20px",
      }}
    >
      <Reveal>
        <div
          style={{
            background: "#ffffff",
            border: "1px solid rgba(28, 36, 30, 0.12)",
            borderRadius: 24,
            padding: "32px clamp(20px, 4vw, 40px)",
            boxShadow: "0 18px 46px rgba(20, 32, 23, 0.06)",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            gap: 32,
            alignItems: "start",
          }}
        >
          {/* Left Copy */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <span className={s.eyebrow}>
              <span className={s.signalDot} /> SHARE YOUR THOUGHTS
            </span>
            <h2
              style={{
                margin: 0,
                fontSize: "clamp(1.65rem, 3vw, 2.25rem)",
                lineHeight: 1.15,
                letterSpacing: "-0.03em",
                color: "#1c241e",
              }}
            >
              Tell us how Strike feels.
            </h2>
            <p style={{ margin: 0, fontSize: "0.94rem", lineHeight: 1.6, color: "#556157", maxWidth: 400 }}>
              Rate your experience in two clicks — tap stars, pick a label, or click quick tags to fill your note instantly.
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, fontSize: "0.8rem", color: "#556157" }}>
              <ShieldCheck size={16} style={{ color: "#3f6212", flexShrink: 0 }} />
              <span>Your email is only used if you want a reply from the Strike team.</span>
            </div>
          </div>

          {/* Right Interactive Form */}
          <form onSubmit={(e) => void handle_feedback_submit(e)} autoComplete="on" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* 1. 1-Click Browser Autofill Email Input */}
            <div>
              <label
                htmlFor="strike-feedback-email"
                style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "#1c241e", marginBottom: 6 }}
              >
                Your Email (click to autofill)
              </label>
              <input
                id="strike-feedback-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
                value={fbEmail}
                onChange={(e) => setFbEmail(e.target.value)}
                style={{
                  width: "100%",
                  padding: "11px 14px",
                  borderRadius: 12,
                  border: "1px solid rgba(28, 36, 30, 0.18)",
                  background: "#f8f9f5",
                  color: "#1c241e",
                  fontSize: "0.9rem",
                  outline: "none",
                }}
              />
            </div>

            {/* 2. Star Performance Rating + Good / Fine / Bad Pills */}
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 14 }}>
              <div>
                <span style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#1c241e", marginBottom: 6 }}>
                  Performance Rating ({activeStars}/5 · {STAR_LABELS[activeStars]})
                </span>
                <div style={{ display: "inline-flex", gap: 4 }} onMouseLeave={() => setHoverRating(0)}>
                  {[1, 2, 3, 4, 5].map((starVal) => {
                    const filled = starVal <= activeStars;
                    return (
                      <button
                        key={starVal}
                        type="button"
                        aria-label={`Rate ${starVal} out of 5 stars`}
                        onMouseEnter={() => setHoverRating(starVal)}
                        onClick={() => setRating(starVal)}
                        style={{
                          border: 0,
                          background: "transparent",
                          padding: 3,
                          cursor: "pointer",
                          color: filled ? "#eab308" : "#cbd5c0",
                          transition: "transform 0.12s ease",
                        }}
                      >
                        <Star size={24} fill={filled ? "#eab308" : "none"} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#1c241e", marginBottom: 6 }}>
                  Overall Feel
                </span>
                <div style={{ display: "inline-flex", gap: 6 }}>
                  {(
                    [
                      { key: "good", label: "Good", icon: ThumbsUp },
                      { key: "fine", label: "Fine", icon: Check },
                      { key: "bad", label: "Bad", icon: ThumbsDown },
                    ] as const
                  ).map((opt) => {
                    const active = sentiment === opt.key;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setSentiment(opt.key)}
                        style={{
                          padding: "6px 12px",
                          borderRadius: 999,
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          border: active ? "1.5px solid #1e2821" : "1px solid rgba(28, 36, 30, 0.16)",
                          background: active ? "#1e2821" : "#f8f9f5",
                          color: active ? "#d6f58a" : "#1c241e",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          cursor: "pointer",
                        }}
                      >
                        <Icon size={13} />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 3. Clickable Quick-Fill Description Chips */}
            <div>
              <span style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#1c241e", marginBottom: 7 }}>
                Tap to quick-fill your feedback
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {QUICK_FEEDBACK_CHIPS.map((chip) => {
                  const active = selectedChips.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handle_chip_click(chip)}
                      style={{
                        padding: "6px 11px",
                        borderRadius: 999,
                        fontSize: "0.76rem",
                        fontWeight: 650,
                        border: active ? "1.5px solid #3f6212" : "1px solid rgba(28, 36, 30, 0.14)",
                        background: active ? "#ecfccb" : "#ffffff",
                        color: active ? "#1e2821" : "#445046",
                        cursor: "pointer",
                      }}
                    >
                      {active ? "✓ " : "+ "}
                      {chip}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Custom Description Box */}
            <div>
              <label
                htmlFor="strike-feedback-note"
                style={{ display: "block", fontSize: "0.78rem", fontWeight: 700, color: "#1c241e", marginBottom: 6 }}
              >
                Description (optional — or tap chips above)
              </label>
              <textarea
                id="strike-feedback-note"
                rows={3}
                placeholder="Write a quick note or tap any tag above to fill automatically…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 13px",
                  borderRadius: 12,
                  border: "1px solid rgba(28, 36, 30, 0.18)",
                  background: "#f8f9f5",
                  color: "#1c241e",
                  fontSize: "0.86rem",
                  fontFamily: "inherit",
                  resize: "vertical",
                }}
              />
            </div>

            {status && (
              <div
                style={{
                  padding: "10px 13px",
                  borderRadius: 10,
                  fontSize: "0.83rem",
                  fontWeight: 650,
                  background: status.kind === "ok" ? "#ecfccb" : "#fee2e2",
                  color: status.kind === "ok" ? "#1e2821" : "#991b1b",
                  border: `1px solid ${status.kind === "ok" ? "#bef264" : "#fca5a5"}`,
                }}
              >
                {status.text}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              style={{
                alignSelf: "flex-start",
                padding: "11px 22px",
                borderRadius: 999,
                border: 0,
                background: "#1e2821",
                color: "#d6f58a",
                fontSize: "0.88rem",
                fontWeight: 750,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                cursor: submitting ? "wait" : "pointer",
              }}
            >
              <Send size={15} />
              <span>{submitting ? "Sending…" : "Send Feedback"}</span>
            </button>
          </form>
        </div>
      </Reveal>
    </section>
  );
}

export default function LandingExperience() {
  const router = useRouter();
  const [is_navigating, start_transition] = useTransition();
  const [nav_target, set_nav_target] = useState<string | null>(null);
  const [nav_percentage, set_nav_percentage] = useState(0);

  const [signedIn, setSignedIn] = useState(false);
  const [user_email, set_user_email] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const reduced = useReducedMotion();
  const dashboardRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 100, damping: 30 });
  const { scrollYProgress: dashboardProgress } = useScroll({ target: dashboardRef, offset: ["start end", "start 0.18"] });
  const dashboardTilt = useTransform(dashboardProgress, [0, 1], [13, 0]);
  const dashboardScale = useTransform(dashboardProgress, [0, 1], [0.91, 1]);
  const dashboardY = useTransform(dashboardProgress, [0, 1], [70, 0]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    const client = createSupabaseBrowserClient();
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (active) {
        setSignedIn(Boolean(session?.user));
        set_user_email(session?.user?.email ?? null);
      }
    });
    void client.auth.getUser().then(({ data }) => {
      if (active) {
        setSignedIn(Boolean(data.user));
        set_user_email(data.user?.email ?? null);
      }
    }).catch(() => {});
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        document.querySelector<HTMLButtonElement>('[aria-controls="mobile-navigation"]')?.focus();
      }
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [menuOpen]);

  const destination = signedIn ? "/dashboard" : "/signup";
  const actionLabel = signedIn ? "Dashboard" : "Get started";
  const workspace_destination = signedIn ? "/dashboard" : "/login";

  // Compute initials and display handle for authenticated user profile pill
  const user_initials = user_email
    ? user_email.slice(0, 2).toUpperCase()
    : "U";
  const user_display_name = user_email ? user_email.split("@")[0] : "Account";

  // Prevent repeated clicks and show instantaneous loading feedback during route rendering
  function handle_navigation(target_href: string, e?: React.MouseEvent) {
    if (e) e.preventDefault();
    if (is_navigating || nav_target) return;
    set_nav_target(target_href);
    set_nav_percentage(16);
    start_transition(() => {
      router.push(target_href);
    });
  }

  // Realistic progressive percentage counter for active route rendering feedback
  useEffect(() => {
    if (!nav_target) {
      return;
    }
    const timer = setInterval(() => {
      set_nav_percentage((previous) => {
        if (previous < 42) return previous + Math.floor(Math.random() * 10 + 12);
        if (previous < 78) return previous + Math.floor(Math.random() * 6 + 6);
        if (previous < 94) return previous + Math.floor(Math.random() * 3 + 1);
        return 95; // Hold at 95% until server component finishes rendering and route mounts
      });
    }, 150);
    return () => clearInterval(timer);
  }, [nav_target]);

  const is_destination_loading = nav_target === destination;
  const is_workspace_loading = nav_target === workspace_destination;

  // data-motion-paused is set to "true" only when paused by the user, matching CSS selector .page[data-motion-paused="true"]
  return <MotionConfig reducedMotion={paused ? "always" : "user"}><div className={s.page} data-motion-paused={paused ? "true" : undefined}>
    <TopNoticeStrip />
    <a className={s.skipLink} href="#main">Skip to content</a>
    {!paused && <motion.div className={s.scrollProgress} style={{ scaleX: reduced ? scrollYProgress : progress }} aria-hidden="true" />}

    {/* Screen-level percentage loader & progress bar while dashboard is rendering */}
    {nav_target && (
      <div
        className={s.topProgressContainer}
        role="progressbar"
        aria-valuenow={nav_percentage}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Loading dashboard"
      >
        <div className={s.topProgressBar} style={{ width: `${nav_percentage}%` }} />
        <div className={s.topProgressPill}>
          <Loader2 size={13} className={s.pillSpinner} />
          <span>{nav_target === "/dashboard" ? "Rendering dashboard…" : "Connecting to workspace…"}</span>
          <span className={s.pillPercentage}>{nav_percentage}%</span>
        </div>
      </div>
    )}

    <header className={s.header}><div className={s.navInner}><Brand /><nav className={s.desktopNav} aria-label="Main navigation"><a href="#product">The product</a><a href="#how-it-works">How it works</a><Link href="/pricing">Pricing</Link><a href="#privacy">Built on trust</a></nav><div className={s.navActions}>{signedIn ? (<><a href="/dashboard" onClick={(e) => handle_navigation("/dashboard", e)} className={`${s.profilePill} ${nav_target === "/dashboard" ? s.buttonLoading : ""}`} title={`Signed in as ${user_email || "User"}`} aria-label="Open your workspace"><span className={s.profileAvatar}>{user_initials}</span><span className={s.profileName}>{user_display_name}</span><span className={s.profileDot} title="Online" /></a><a className={`${s.navCta} ${is_destination_loading ? s.buttonLoading : ""}`} href="/dashboard" onClick={(e) => handle_navigation("/dashboard", e)} aria-busy={is_destination_loading} aria-disabled={Boolean(nav_target)}>{is_destination_loading ? <><span>Opening dashboard…</span><Loader2 size={15} className={s.spinIcon} /></> : <><span>Dashboard</span><ArrowUpRight size={15} /></>}</a></>) : (<><a href="/login" onClick={(e) => handle_navigation("/login", e)} className={`${s.login} ${nav_target === "/login" ? s.buttonLoading : ""}`} aria-busy={nav_target === "/login"} aria-disabled={Boolean(nav_target)}>{nav_target === "/login" ? <span className={s.inlineLoading}><Loader2 size={12} className={s.spinIcon} /><span>Logging in…</span></span> : "Log in"}</a><a className={`${s.navCta} ${nav_target === "/signup" ? s.buttonLoading : ""}`} href="/signup" onClick={(e) => handle_navigation("/signup", e)} aria-busy={nav_target === "/signup"} aria-disabled={Boolean(nav_target)}>{nav_target === "/signup" ? <><span>Loading…</span><Loader2 size={15} className={s.spinIcon} /></> : <><span>Start 7-Day Free Trial</span><ArrowUpRight size={15} /></>}</a></>)}<button className={s.menuToggle} type="button" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button></div></div>
      {menuOpen && <nav id="mobile-navigation" className={s.mobileNav} aria-label="Mobile navigation"><a href="#product" onClick={() => setMenuOpen(false)}>The product<ArrowUpRight size={18} /></a><a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works<ArrowUpRight size={18} /></a><Link href="/pricing" onClick={() => setMenuOpen(false)}>Pricing<ArrowUpRight size={18} /></Link><a href="#privacy" onClick={() => setMenuOpen(false)}>Built on trust<ArrowUpRight size={18} /></a>{signedIn ? (<><a href="/dashboard" onClick={(e) => { setMenuOpen(false); handle_navigation("/dashboard", e); }} className={s.mobileProfileRow}><div className={s.mobileProfileLeft}><span className={s.profileAvatar}>{user_initials}</span><div><strong>{user_display_name}</strong><small>{user_email || "Signed in"}</small></div></div><ArrowUpRight size={18} /></a><a href="/dashboard" onClick={(e) => { setMenuOpen(false); handle_navigation("/dashboard", e); }} className={s.mobileDashboardLink}><span>Open Dashboard</span><ArrowUpRight size={18} /></a></>) : (<a href="/login" onClick={(e) => { setMenuOpen(false); handle_navigation("/login", e); }}>Log in<ArrowUpRight size={18} /></a>)}</nav>}
    </header>

    <main id="main">
      <section className={s.hero}>
        <div className={s.heroCopy}><Reveal><span className={s.heroEyebrow}><span className={s.signalDot} /> EMAIL INTELLIGENCE. HUMAN PRIORITIES.</span></Reveal><Reveal delay={0.08}><h1>Stay in <br />the loop.<br /><span className={s.heroSerif}>Out of the <br />inbox.</span><span className={s.headingPeriod}>*</span></h1></Reveal><Reveal delay={0.16}><p className={s.heroDescription}>Your inbox is full. <br />Your attention shouldn’t be.<br /><span>Strike turns the emails that matter into clear, actionable briefs. Straight to your WhatsApp.</span></p><div className={s.heroActions}><a href={destination} onClick={(e) => handle_navigation(destination, e)} className={`${s.primaryButton} ${is_destination_loading ? s.buttonLoading : ""}`} aria-busy={is_destination_loading} aria-disabled={Boolean(nav_target)}>{is_destination_loading ? <><span>{signedIn ? "Opening your dashboard…" : "Loading…"}</span><Loader2 size={19} className={s.spinIcon} /></> : <>{signedIn ? "Open your dashboard" : "Find your focus"}<ArrowUpRight size={19} /></>}</a><a href="#product" className={s.textButton}><span className={s.playIcon}><ArrowDown size={15} /></span>See it in action</a></div></Reveal></div>
        <SignalSculpture paused={paused} />
        <div className={s.heroFootnote}><span><ShieldCheck size={15} /> Free 7-day trial right after creating your account · No payment needed.</span><a href="#product">SCROLL TO FIND YOUR SIGNAL<ArrowDown size={14} /></a></div>
      </section>

      <div className={s.integrationStrip}><span>FITS INTO YOUR DAY.<br /><strong>Not the other way around.</strong></span><div className={s.integrationFlow}><span><svg width="25" height="20" viewBox="0 0 25 20" aria-hidden="true"><path d="M2 18V3L12.5 11L23 3V18" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" /></svg>Gmail</span><i /><span className={s.integrationStrike}><StrikeMark />strike</span><i /><span><MessageCircle size={26} strokeWidth={1.6} />WhatsApp</span></div><span className={s.stripNote}>Less switching.<br />More doing.</span></div>

      <section id="product" className={s.productSection}><div className={s.productInner}><div className={s.sectionTop}><span className={s.eyebrow}><span className={s.signalDot} /> YOUR DAILY DOSE OF CLARITY</span><span className={s.sectionIndex}>01 / THE PRODUCT</span></div><Reveal className={s.productHeading}><h2>A busy inbox.<br /><span>A quiet mind.</span></h2><div><p>Everything that needs you.<br />Nothing that doesn’t.</p><span className={s.demoHint}><ArrowDownLeft size={19} /> This is a real playground. Try it.</span></div></Reveal>
        <div className={s.dashboardPerspective} ref={dashboardRef}><motion.div style={paused || reduced ? undefined : { rotateX: dashboardTilt, scale: dashboardScale, y: dashboardY }} className={s.dashboardMotion}><LandingDashboard /></motion.div></div>
        <div className={s.productCaption}><span><span className={s.signalDot} /> Interactive demo · Fictional inbox, real interactions</span><span>BUILT FOR YOUR NEXT MOVE<ArrowUpRight size={13} /></span></div>
        <div className={s.productPrinciples}><Reveal><span>01 — FIND THE SIGNAL</span><h3>Important beats unread.</h3><p>Surface the deadlines, decisions, and conversations that need you.</p></Reveal><Reveal delay={0.08}><span>02 — GET THE GIST</span><h3>Less reading. More knowing.</h3><p>Get the context and next steps, without digging through the thread.</p></Reveal><Reveal delay={0.16}><span>03 — KEEP MOVING</span><h3>Your brief comes to you.</h3><p>Text or voice, delivered to WhatsApp. Your attention stays yours.</p></Reveal></div>
      </div></section>

      <Journey paused={paused} />

      <section className={s.manifesto}><Reveal><span className={s.eyebrow}>THIS IS WHAT HEADSPACE LOOKS LIKE.</span><h2>Be there for the deal.<br />The big idea.<br /><span>The rest of your life.</span></h2><div className={s.manifestoBottom}><StrikeMark /><p>Your best work doesn’t happen in your inbox.<br />We’re here to help you get back to it.</p><a href={destination} onClick={(e) => handle_navigation(destination, e)} className={`${s.roundArrow} ${is_destination_loading ? s.buttonLoading : ""}`} aria-label={is_destination_loading ? "Opening dashboard…" : actionLabel} aria-busy={is_destination_loading} aria-disabled={Boolean(nav_target)}>{is_destination_loading ? <Loader2 size={25} className={s.spinIcon} /> : <ArrowUpRight size={25} />}</a></div></Reveal><span className={s.manifestoAsterisk} aria-hidden="true">✳</span></section>

      <section id="privacy" className={s.trustSection}><div className={s.sectionTop}><span className={s.eyebrow}>PERSONAL MEANS PERSONAL.</span><span className={s.sectionIndex}>03 / BUILT ON TRUST</span></div><div className={s.trustGrid}><Reveal><div className={s.trustArt} aria-hidden="true"><div className={s.trustRing} /><div className={s.fingerprint}><Fingerprint size={100} strokeWidth={0.8} /></div><span className={s.trustStamp}><ShieldCheck size={14} /> YOUR INBOX. YOUR CONTROL.</span></div></Reveal><Reveal><h2>Earned access.<br /><span>Never assumed.</span></h2><p>Your email is personal. Connecting it to something new should feel like a decision you understand.</p><div className={s.trustRow}><LockKeyhole size={19} /><div><h3>Your password stays with Google.</h3><p>Connect through Google OAuth. Strike never asks for your Gmail password.</p></div></div><div className={s.trustRow}><SlidersHorizontal size={19} /><div><h3>You set the boundaries.</h3><p>Choose your delivery preferences and disconnect your Gmail account from your dashboard.</p></div></div><div className={s.trustRow}><ShieldCheck size={19} /><div><h3>Clarity about your data, too.</h3><p>Understand what’s processed, which services help deliver your briefs, and how to request deletion.</p></div></div><Link href="/privacy" className={s.privacyLink}>Read our privacy policy<ArrowUpRight size={16} /></Link></Reveal></div></section>

      <section id="questions" className={s.faqSection}><Reveal><span className={s.eyebrow}>A LITTLE MORE CLARITY.</span><h2>Good questions.<br /><span>Straight answers.</span></h2><p>Still curious?<br /><a href="mailto:mohitkumawatwork@gmail.com">Say hello <ArrowUpRight size={14} /></a></p></Reveal><div className={s.faqList}>{faqs.map((faq, i) => <div key={faq.question} className={`${s.faqItem} ${openFaq === i ? s.faqOpen : ""}`}><h3><button type="button" aria-expanded={openFaq === i} aria-controls={`faq-answer-${i}`} id={`faq-question-${i}`} onClick={() => setOpenFaq(openFaq === i ? null : i)}><span>{faq.question}</span>{openFaq === i ? <Minus size={18} /> : <Plus size={18} />}</button></h3><div id={`faq-answer-${i}`} role="region" aria-labelledby={`faq-question-${i}`} hidden={openFaq !== i}><p>{faq.answer}</p></div></div>)}</div></section>

      <LandingFeedbackSection prefilledEmail={user_email} />

      <section className={s.finalCta}><div className={s.ctaTop}><span className={s.eyebrow}><span className={s.signalDot} /> 7-DAY FREE TRIAL ON SIGNUP.</span><span>PRICING PLANS COMING SOON.</span></div><Reveal><h2>A little less inbox.<br /><span>A little more you.</span></h2><a href={destination} onClick={(e) => handle_navigation(destination, e)} className={`${s.primaryButton} ${is_destination_loading ? s.buttonLoading : ""}`} aria-busy={is_destination_loading} aria-disabled={Boolean(nav_target)}>{is_destination_loading ? <><span>{signedIn ? "Opening your dashboard…" : "Getting started…"}</span><Loader2 size={20} className={s.spinIcon} /></> : <>{signedIn ? "Open your dashboard" : "Start your 7-day free trial"}<ArrowUpRight size={20} /></>}</a><p>Create your account to start your 7-day free trial instantly. <Link href="/pricing" style={{ textDecoration: "underline" }}>See plans</Link>.</p></Reveal><div className={s.ctaOrbit} aria-hidden="true"><StrikeMark /></div></section>
    </main>

    <footer className={s.footer}><div className={s.footerTop}><Brand /><p>Intelligence for your inbox.<br />Space for everything else.</p><a href="#main" className={s.backTop}>Back to top<ArrowUpRight size={17} /></a></div><div className={s.footerBottom}><span>© {new Date().getFullYear()} Strike</span><div><Link href="/pricing">Pricing</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><a href="mailto:mohitkumawatwork@gmail.com">Contact</a><button type="button" aria-pressed={paused} onClick={() => setPaused(!paused)}><span className={paused ? s.motionOff : s.motionOn} />{paused ? "Motion paused" : "Pause motion"}</button></div><span>LESS, BUT BETTER.</span></div></footer>
  </div></MotionConfig>;
}
/* ══════ The Landing Experience feature ends here ══════ */

