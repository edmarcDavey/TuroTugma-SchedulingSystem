/**
 * @file pages/HomePage.js
 * @module pages/HomePage
 * @description Public landing page route (/) assembling Hero, Features, How It Works, and Live Preview.
 */

import FeaturesSection from "../features/homepage/FeaturesSection";
import HowItWorksSection from "../features/homepage/HowItWorksSection";
import PublicDashboardPreview from "../features/homepage/PublicDashboardPreview";
// import PublicDashboard from "./components/PublicDashboard";
import Header from "../components/common/Header";
import Footer from "../components/common/Footer";
import HeroSection from "../features/homepage/HeroSection";
// import FeaturesSection from "../features/homepage/FeaturesSection";
// import HowItWorksSection from "../features/homepage/HowItWorksSection";
// import PublicDashboardPreview from "../features/homepage/PublicDashboardPreview";
// import SocialProofSection from "./components/SocialProofSection";

export default function HomepagePage() {
  return (
    <>
      <Header />
      <main>
        <HeroSection />
        <FeaturesSection />
        <HowItWorksSection />
        <PublicDashboardPreview />
        {/* <SocialProofSection /> */}
      </main>
      <Footer />
    </>
  );
}
