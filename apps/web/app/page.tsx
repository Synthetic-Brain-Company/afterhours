import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { DiscoveryExperience } from '@/components/discovery-studio';

export default function HomePage() {
  return (
    <>
      <SiteHeader active="home" />
      <DiscoveryExperience />
      <SiteFooter />
    </>
  );
}
