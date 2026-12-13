import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { ArrowUpRight, Github } from "lucide-react";

const Submit = () => {
  return (
    <Layout>
      <section className="bg-hero-gradient pb-16 pt-12 md:pb-20 md:pt-14">
        <div className="container max-w-5xl">
          <div className="max-w-2xl">
            <h1 className="text-balance text-4xl font-semibold tracking-tight md:text-5xl">
              Submit a <span className="font-serif-display italic text-primary">hackathon</span>
            </h1>
            <p className="mt-3 text-muted-foreground">
              Found a public hackathon that belongs in the directory? Share it with the project.
            </p>
          </div>
        </div>
      </section>

      <section className="py-16">
        <div className="container max-w-2xl">
          <div className="rounded-2xl border border-border bg-card p-8 shadow-card">
            <h2 className="text-2xl font-semibold">Help improve the public listings</h2>
            <p className="mt-3 leading-7 text-muted-foreground">
              This site does not currently store hackathon suggestions from this page. You can share a missing source or listing with the project on GitHub; please include its public organizer URL so a maintainer can verify it.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button asChild className="bg-primary-gradient shadow-glow">
                <a href="https://github.com/ZainabTravadi/HackRadar" target="_blank" rel="noreferrer">
                  <Github className="mr-2 h-4 w-4" /> Open the HackRadar repository <ArrowUpRight className="ml-2 h-4 w-4" />
                </a>
              </Button>
              <Button asChild variant="outline"><Link to="/transparency">How listings are collected</Link></Button>
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
};

export default Submit;
