import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Layout } from "@/components/Layout";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <Layout>
      <main className="container flex min-h-[65vh] items-center justify-center py-16">
      <div className="max-w-lg text-center">
        <h1 className="mb-4 text-4xl font-bold">404</h1>
        <h2 className="mb-4 text-xl font-semibold">This page isn’t on the radar.</h2>
        <p className="mb-6 text-muted-foreground">The address may be incorrect or the page may have moved.</p>
        <div className="flex flex-wrap justify-center gap-4">
          <Link to="/" className="rounded-full bg-primary px-5 py-3 font-medium text-primary-foreground">Go to HackRadar home</Link>
          <Link to="/hackathons" className="rounded-full border border-border px-5 py-3 font-medium">Browse hackathons</Link>
        </div>
      </div>
      </main>
    </Layout>
  );
};

export default NotFound;
