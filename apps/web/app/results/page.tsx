import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { ResultsView } from '@/components/results-view';

export default function ResultsPage() {
  return (
    <>
      <SiteHeader active="results" />
      <ResultsView />
      <SiteFooter />
    </>
  );
}
