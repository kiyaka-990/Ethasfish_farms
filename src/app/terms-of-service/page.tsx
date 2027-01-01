import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { type LegalSection } from '@/components/LegalPage';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Terms of Service',
  description:
    'The terms that apply when you use www.ethasfishfarms.com or order fresh Nile tilapia, fingerlings, fish feeds and aquaculture consultancy from Ethasfish Farms in Kisumu, Kenya.',
  path: '/terms-of-service',
  keywords: ['Ethasfish Farms terms of service', 'online fish order terms Kenya', 'M-Pesa order terms']
});

const sections: LegalSection[] = [
  {
    id: 'about-these-terms',
    heading: 'About these terms',
    body: (
      <>
        <p>
          These Terms of Service (&ldquo;Terms&rdquo;) govern your use of{' '}
          <Link href="/">www.ethasfishfarms.com</Link> and any order you place with Ethasfish Farms through our
          website, WhatsApp, phone or in person at our farm or outlets.
        </p>
        <p>
          By using our website or placing an order, you agree to these Terms and to our{' '}
          <Link href="/privacy-policy">Privacy Policy</Link> and{' '}
          <Link href="/delivery-refund-policy">Delivery &amp; Refund Policy</Link>. If you do not agree, please do
          not use the website or place an order.
        </p>
      </>
    )
  },
  {
    id: 'about-us',
    heading: 'About Ethasfish Farms',
    body: (
      <>
        <p>
          Ethasfish Farms is a fish farm based at Othany East, Seme Sub-County, Kisumu County, Kenya. We supply
          fresh Nile tilapia (whole and filleted), Nile tilapia fingerlings, floating fish feeds and tilapia and
          catfish aquaculture consultancy. You can reach us on WhatsApp or phone at{' '}
          <a href="tel:+254712696427">+254 712 696427</a> or <a href="tel:+254737548998">+254 737 548998</a>, or
          at <a href="mailto:info@ethasfarms.co.ke">info@ethasfarms.co.ke</a>.
        </p>
      </>
    )
  },
  {
    id: 'products-and-availability',
    heading: 'Products and availability',
    body: (
      <>
        <ul>
          <li>
            <strong>Fresh fish:</strong> whole and filleted Nile tilapia are natural products. Fish size, weight,
            appearance and availability can vary slightly from batch to batch, and weights shown are approximate.
          </li>
          <li>
            <strong>Fingerlings and feeds:</strong> fingerlings are supplied live in the batch sizes shown on the
            website or agreed with our team. Feeds are supplied in the pack sizes shown or agreed with our team.
          </li>
          <li>
            <strong>Availability:</strong> all products are subject to availability. If an item becomes
            unavailable after you order, we will contact you to offer an alternative or cancel the affected item.
          </li>
          <li>
            <strong>Images and descriptions:</strong> photos and descriptions are for illustration and general
            information. Packaging, labels and batch sizes may change without notice.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'orders',
    heading: 'Orders and acceptance',
    body: (
      <>
        <p>
          When you place an order on our website, you will receive an order number in the format EF-XXXX-XXXX.
          Your order is an offer to buy, and a contract is formed only when we confirm the order and payment (for
          example through your payment confirmation, receipt or WhatsApp message).
        </p>
        <p>
          We may decline or cancel an order if the item is unavailable, if there is an error in the price or
          product information, if delivery is not possible to your location, or if we reasonably suspect fraud or
          misuse. If you have already paid for an order we cancel, we will refund that payment as described in
          our <Link href="/delivery-refund-policy">Delivery &amp; Refund Policy</Link>.
        </p>
        <p>
          Please give accurate contact and delivery details and keep your phone reachable around the delivery
          time so our team or rider can contact you.
        </p>
      </>
    )
  },
  {
    id: 'prices-and-payment',
    heading: 'Prices and payment',
    body: (
      <>
        <ul>
          <li>All prices are shown in Kenyan Shillings (KSh). The price payable is the price shown at checkout or confirmed by our team when you order, plus any agreed delivery fee.</li>
          <li>
            <strong>Online payment:</strong> we accept M-Pesa through Paybill <strong>4998292</strong>. You can
            approve the STK push sent to your phone, or pay manually via M-Pesa &rarr; Lipa na M-Pesa &rarr; Pay
            Bill &rarr; Business No. 4998292 &rarr; Account No. = your order number. Payment is required before
            delivery unless we agree otherwise with you.
          </li>
          <li>
            <strong>In-person payment:</strong> at our farm or outlets, our team will confirm the accepted payment
            method and the exact Paybill or account details before you pay. Always confirm the details with staff
            on site.
          </li>
          <li>
            <strong>Never share your M-Pesa PIN.</strong> Our staff will never ask for your M-Pesa PIN.
          </li>
          <li>
            Promotions apply only for the period or while stocks last and cannot be combined unless we state
            otherwise.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'delivery-and-pickup',
    heading: 'Delivery and pickup',
    body: (
      <>
        <ul>
          <li>
            <strong>Kisumu County:</strong> standard same-day delivery is available within Kisumu County at{' '}
            <strong>KSh 200</strong>, as shown at checkout.
          </li>
          <li>
            <strong>Other regions:</strong> for delivery outside Kisumu County &mdash; including Nairobi,
            Kakamega, Vihiga, Siaya, Bungoma, Busia, Homa Bay, Migori, Kisii and wider Western Kenya &mdash;
            arrange scheduled dispatch with us on WhatsApp. The transport arrangement and fee will be confirmed
            before dispatch.
          </li>
          <li>
            <strong>Pickup:</strong> you can collect an order from our farm at Othany East, Seme Sub-County,
            Kisumu County during business hours. We will confirm on WhatsApp when your order is ready.
          </li>
          <li>
            Delivery timelines are estimates and may be affected by weather, traffic, road conditions, order
            timing or availability. We will contact you if there is a significant delay.
          </li>
          <li>
            Please check your order when it arrives. Risk in the goods passes to you on delivery or collection.
            Full details are in our <Link href="/delivery-refund-policy">Delivery &amp; Refund Policy</Link>.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'cancellations-quality-refunds',
    heading: 'Cancellations, quality issues and refunds',
    body: (
      <>
        <ul>
          <li>
            <strong>Before dispatch:</strong> if you need to cancel or change an order, contact us as soon as
            possible on WhatsApp. If dispatch has not yet started, we will cancel the order and refund any
            payment received.
          </li>
          <li>
            <strong>After dispatch:</strong> because fish and other products are perishable, orders cannot
            normally be cancelled once they have been dispatched.
          </li>
          <li>
            <strong>Quality issues:</strong> if you receive the wrong item, a missing item, or fish that is
            damaged, spoiled or not as ordered, contact us within <strong>24 hours of delivery</strong> with your
            order number and photos where possible. After we verify the issue, we will offer a replacement or a
            refund.
          </li>
          <li>
            This summary is subject to the full <Link href="/delivery-refund-policy">Delivery &amp; Refund Policy</Link>,
            which forms part of these Terms.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'fingerlings-feeds-consultancy',
    heading: 'Fingerlings, feeds and consultancy',
    body: (
      <>
        <ul>
          <li>
            <strong>Fingerlings:</strong> we supply disease-free Nile tilapia fingerlings with free survival and
            acclimation guidance for the first two weeks after stocking. Actual survival depends on factors
            outside our control, including pond preparation, water quality, feeding, handling and management.
            Please report any dead or weak fingerlings on arrival within 24 hours as set out in our{' '}
            <Link href="/delivery-refund-policy">Delivery &amp; Refund Policy</Link>.
          </li>
          <li>
            <strong>Feeds:</strong> our floating fish feeds should be stored in a cool, dry place and used in line
            with the guidance on the packaging or from our team.
          </li>
          <li>
            <strong>Consultancy:</strong> our aquaculture consultancy provides recommendations based on the
            information and site conditions available to us. Farm results depend on many factors, including
            weather, water quality, management and market conditions, so we cannot guarantee specific yields or
            profits.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'food-safety',
    heading: 'Food safety and handling',
    body: (
      <>
        <p>
          Our fish is a fresh, perishable food product. Once it is delivered or collected, please refrigerate or
          freeze it promptly, keep it separate from ready-to-eat foods, and cook it thoroughly before eating. Any
          nutrition information we publish is general information, not medical or dietary advice.
        </p>
      </>
    )
  },
  {
    id: 'acceptable-use',
    heading: 'Acceptable use of our website',
    body: (
      <>
        <p>You agree not to:</p>
        <ul>
          <li>use our website for any unlawful, fraudulent or misleading purpose;</li>
          <li>place false orders, impersonate another person, or misuse another person&apos;s phone number or payment details;</li>
          <li>scrape, copy, harvest or systematically extract content or data from the website without our written permission; or</li>
          <li>interfere with the security, availability or operation of the website or ordering system.</li>
        </ul>
      </>
    )
  },
  {
    id: 'intellectual-property',
    heading: 'Intellectual property',
    body: (
      <>
        <p>
          The Ethasfish Farms name, logo, website design, text, graphics, photos, product descriptions and other
          content on this website are owned by Ethasfish Farms or used with permission. You may view, share
          links to, and print pages for your own personal, non-commercial use. You may not reproduce, republish
          or use our content for commercial purposes without our written permission.
        </p>
      </>
    )
  },
  {
    id: 'third-party-services',
    heading: 'Third-party links and services',
    body: (
      <>
        <p>
          Our website uses third-party services such as account sign-in, maps and WhatsApp, and may link to
          third-party websites. Those services are governed by their own terms and privacy policies. We are not
          responsible for the content or practices of third-party websites or services.
        </p>
      </>
    )
  },
  {
    id: 'liability',
    heading: 'Limitation of liability',
    body: (
      <>
        <p>
          To the extent permitted by Kenyan law, Ethasfish Farms is not liable for indirect or consequential
          losses, such as loss of profit or business opportunity, or for delays or failures caused by events
          beyond our reasonable control (including weather, traffic, road closures or network or M-Pesa
          interruptions).
        </p>
        <p>
          Our total liability for any order is limited to the amount you paid for that order. Nothing in these
          Terms excludes or limits any liability that cannot be excluded or limited under Kenyan law, including
          your rights under applicable consumer protection law.
        </p>
      </>
    )
  },
  {
    id: 'governing-law',
    heading: 'Governing law and disputes',
    body: (
      <>
        <p>
          These Terms are governed by the laws of Kenya. If you have a concern about an order or these Terms,
          please contact us first so we can try to resolve it quickly. Any dispute that cannot be resolved
          amicably will be subject to the jurisdiction of the courts of Kenya.
        </p>
      </>
    )
  },
  {
    id: 'changes',
    heading: 'Changes to these terms',
    body: (
      <>
        <p>
          We may update these Terms from time to time to reflect changes to our products, services or legal
          obligations. The updated version will be posted on this page with a new &ldquo;Last updated&rdquo;
          date. The Terms that apply to your order are those in force when you place the order, unless a change
          is required by law.
        </p>
      </>
    )
  },
  {
    id: 'contact',
    heading: 'Contact us',
    body: (
      <>
        <p>Questions about these Terms? Reach us at:</p>
        <ul>
          <li>
            <strong>WhatsApp or phone:</strong> <a href="tel:+254712696427">+254 712 696427</a> /{' '}
            <a href="tel:+254737548998">+254 737 548998</a>
          </li>
          <li>
            <strong>Email:</strong> <a href="mailto:info@ethasfarms.co.ke">info@ethasfarms.co.ke</a>
          </li>
          <li>
            <strong>Address:</strong> Ethasfish Farms, Othany East, Seme Sub-County, Kisumu County, Kenya
          </li>
        </ul>
        <p>
          See also our <Link href="/privacy-policy">Privacy Policy</Link> and{' '}
          <Link href="/delivery-refund-policy">Delivery &amp; Refund Policy</Link>.
        </p>
      </>
    )
  }
];

export default function TermsOfServicePage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro="The terms that apply when you use the Ethasfish Farms website or order fresh Nile tilapia, fingerlings, feeds and aquaculture services from us."
      path="/terms-of-service"
      sections={sections}
    />
  );
}
