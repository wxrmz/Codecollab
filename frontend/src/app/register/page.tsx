"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import api, { errMsg } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { User } from "@/types";
import { AuthLink, AuthShell, Field } from "@/components/ui/AuthShell";

export default function RegisterPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.post<{ user: User }>(`/api/auth/register`, { username, email, password });
      login(res.data.user);
      router.push("/");
    } catch (err: unknown) {
      setError(errMsg(err, "Something went wrong"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Create your account" subtitle="Free, and ready in under a minute" error={error}
      footer={<>Already have an account? <AuthLink href="/login">Sign in</AuthLink></>}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field id="username" label="Username" type="text" value={username} onChange={(e) => setUsername(e.target.value)}
          autoComplete="username" minLength={3} required autoFocus hint="Teammates add you to projects by this name" />
        <Field id="email" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
          autoComplete="email" required />
        <Field id="password" label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password" minLength={6} required hint="At least 6 characters" />
        <button type="submit" disabled={loading} className="btn-primary w-full !h-[52px] !text-[17px] mt-2">
          {loading ? <><span className="spinner !border-black/20 !border-t-black" /> Creating account…</> : "Create account"}
        </button>
      </form>
    </AuthShell>
  );
}
