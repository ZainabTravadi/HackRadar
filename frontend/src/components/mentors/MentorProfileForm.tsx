import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  DAY_LABELS,
  EXPERIENCE_LABELS,
  FORMAT_LABELS,
  splitCommaList,
  useMyMentorProfile,
  useUpsertMentorProfile,
  type AvailabilitySlot,
  type ExperienceLevel,
  type MentoringFormat,
} from '@/lib/mentorApi';

export function MentorProfileForm() {
  const { data, isLoading } = useMyMentorProfile();
  const upsert = useUpsertMentorProfile();

  const [displayName, setDisplayName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [technicalSkills, setTechnicalSkills] = useState('');
  const [expertiseAreas, setExpertiseAreas] = useState('');
  const [domains, setDomains] = useState('');
  const [preferredTopics, setPreferredTopics] = useState('');
  const [programmingLanguages, setProgrammingLanguages] = useState('');
  const [techStacks, setTechStacks] = useState('');
  const [spokenLanguages, setSpokenLanguages] = useState('English');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('advanced');
  const [mentoringFormat, setMentoringFormat] = useState<MentoringFormat>('flexible');
  const [timezone, setTimezone] = useState('UTC');
  const [maxCapacity, setMaxCapacity] = useState(3);
  const [isAcceptingRequests, setIsAcceptingRequests] = useState(true);
  const [isPublic, setIsPublic] = useState(true);
  const [availabilitySlots, setAvailabilitySlots] = useState<AvailabilitySlot[]>([]);

  useEffect(() => {
    const m = data?.mentor;
    if (!m) return;
    setDisplayName(m.displayName);
    setHeadline(m.headline ?? '');
    setBio(m.bio ?? '');
    setTechnicalSkills(m.technicalSkills.join(', '));
    setExpertiseAreas(m.expertiseAreas.join(', '));
    setDomains(m.domains.join(', '));
    setPreferredTopics(m.preferredTopics.join(', '));
    setProgrammingLanguages(m.programmingLanguages.join(', '));
    setTechStacks(m.techStacks.join(', '));
    setSpokenLanguages(m.spokenLanguages.join(', '));
    setExperienceLevel(m.experienceLevel);
    setMentoringFormat(m.mentoringFormat);
    setTimezone(m.timezone);
    setMaxCapacity(m.maxCapacity);
    setIsAcceptingRequests(m.isAcceptingRequests);
    setIsPublic(m.isPublic);
    setAvailabilitySlots(m.availabilitySlots);
  }, [data]);

  const addSlot = () => {
    setAvailabilitySlots((prev) => [...prev, { dayOfWeek: 1, startTime: '14:00', endTime: '16:00' }]);
  };

  const updateSlot = (index: number, patch: Partial<AvailabilitySlot>) => {
    setAvailabilitySlots((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const removeSlot = (index: number) => {
    setAvailabilitySlots((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await upsert.mutateAsync({
        displayName: displayName.trim(),
        headline: headline.trim() || null,
        bio: bio.trim() || null,
        technicalSkills: splitCommaList(technicalSkills),
        expertiseAreas: splitCommaList(expertiseAreas),
        domains: splitCommaList(domains),
        preferredTopics: splitCommaList(preferredTopics),
        programmingLanguages: splitCommaList(programmingLanguages),
        techStacks: splitCommaList(techStacks),
        spokenLanguages: splitCommaList(spokenLanguages),
        experienceLevel,
        mentoringFormat,
        timezone: timezone.trim() || 'UTC',
        maxCapacity: Number(maxCapacity),
        isAcceptingRequests,
        isPublic,
        availabilitySlots,
      });
      toast.success('Mentor profile saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save mentor profile.');
    }
  };

  if (isLoading) {
    return <p className="py-8 text-center text-sm text-muted-foreground">Loading mentor profile…</p>;
  }

  return (
    <Card className="rounded-3xl">
      <CardHeader>
        <CardTitle>{data?.mentor ? 'Update your mentor profile' : 'Become a mentor'}</CardTitle>
        <CardDescription>
          Share your actual skills, domains, mentoring preferences, weekly UTC availability windows, and active mentorship capacity.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="mentor-name">Display name *</Label>
              <Input
                id="mentor-name"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mentor-headline">Headline</Label>
              <Input
                id="mentor-headline"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="e.g., Backend Engineer · Distributed Systems"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mentor-bio">Bio</Label>
            <Textarea
              id="mentor-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Briefly describe the challenges you enjoy helping hackathon teams solve."
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="mentor-skills">Technical skills (comma-separated)</Label>
              <Input
                id="mentor-skills"
                value={technicalSkills}
                onChange={(e) => setTechnicalSkills(e.target.value)}
                placeholder="Python, React, PostgreSQL, Docker"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mentor-expertise">Areas of expertise</Label>
              <Input
                id="mentor-expertise"
                value={expertiseAreas}
                onChange={(e) => setExpertiseAreas(e.target.value)}
                placeholder="Model Deployment, Threat Modeling, System Design"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mentor-domains">Industry / domain experience</Label>
              <Input
                id="mentor-domains"
                value={domains}
                onChange={(e) => setDomains(e.target.value)}
                placeholder="AI/ML, FinTech, Cybersecurity, IoT"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mentor-topics">Preferred mentoring topics</Label>
              <Input
                id="mentor-topics"
                value={preferredTopics}
                onChange={(e) => setPreferredTopics(e.target.value)}
                placeholder="Architecture review, Debugging, Product validation"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mentor-langs">Programming languages</Label>
              <Input
                id="mentor-langs"
                value={programmingLanguages}
                onChange={(e) => setProgrammingLanguages(e.target.value)}
                placeholder="TypeScript, Python, Go"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mentor-stacks">Technology stacks</Label>
              <Input
                id="mentor-stacks"
                value={techStacks}
                onChange={(e) => setTechStacks(e.target.value)}
                placeholder="MERN, FastAPI, Next.js, Kubernetes"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Experience level</Label>
              <Select value={experienceLevel} onValueChange={(v) => setExperienceLevel(v as ExperienceLevel)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(EXPERIENCE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Communication format</Label>
              <Select value={mentoringFormat} onValueChange={(v) => setMentoringFormat(v as MentoringFormat)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(FORMAT_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mentor-spoken">Spoken languages</Label>
              <Input
                id="mentor-spoken"
                value={spokenLanguages}
                onChange={(e) => setSpokenLanguages(e.target.value)}
                placeholder="English, Hindi"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mentor-capacity">Mentorship capacity</Label>
              <Input
                id="mentor-capacity"
                type="number"
                min={1}
                max={50}
                value={maxCapacity}
                onChange={(e) => setMaxCapacity(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-border/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">Weekly availability windows (UTC)</p>
                <p className="text-xs text-muted-foreground">Used for availability-aware matching and conflict checks.</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={addSlot} className="rounded-full">
                <Plus className="mr-1 h-3.5 w-3.5" />
                Add window
              </Button>
            </div>
            {availabilitySlots.length === 0 ? (
              <p className="text-xs text-muted-foreground">No weekly windows added yet.</p>
            ) : (
              <div className="space-y-2">
                {availabilitySlots.map((slot, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2">
                    <Select
                      value={String(slot.dayOfWeek)}
                      onValueChange={(v) => updateSlot(idx, { dayOfWeek: Number(v) })}
                    >
                      <SelectTrigger className="w-[100px]"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DAY_LABELS.map((label, dayIdx) => (
                          <SelectItem key={label} value={String(dayIdx)}>{label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="time"
                      className="w-[125px]"
                      value={slot.startTime}
                      onChange={(e) => updateSlot(idx, { startTime: e.target.value })}
                    />
                    <span className="text-xs text-muted-foreground">to</span>
                    <Input
                      type="time"
                      className="w-[125px]"
                      value={slot.endTime}
                      onChange={(e) => updateSlot(idx, { endTime: e.target.value })}
                    />
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeSlot(idx)} aria-label="Remove slot">
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="mentor-tz">Timezone</Label>
              <Input id="mentor-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="UTC" />
            </div>
            <label className="flex items-center justify-between rounded-2xl border border-border/70 px-4 py-3 text-sm">
              <span>Accepting requests</span>
              <Switch checked={isAcceptingRequests} onCheckedChange={setIsAcceptingRequests} />
            </label>
            <label className="flex items-center justify-between rounded-2xl border border-border/70 px-4 py-3 text-sm">
              <span>Public profile</span>
              <Switch checked={isPublic} onCheckedChange={setIsPublic} />
            </label>
          </div>

          <Button type="submit" disabled={upsert.isPending} className="rounded-full bg-primary-gradient px-6">
            {upsert.isPending ? 'Saving…' : 'Save mentor profile'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
