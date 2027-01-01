import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { type LegalSection } from '@/components/LegalPage';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Delivery & Refund Policy',
  description:
    'Ethasfish Farms delivery areas, KSh 200 same-day delivery in Kisumu County, scheduled dispatch across Kenya, pickup at Othany East, and our 24-hour quality complaint and refund policy.',
  path: '/delivery-refund-policy',
  keywords: [
    'Ethasfish Farms delivery policy',
    'fish delivery Kisumu',
    'fish order refund policy Kenya',
    'tilapia delivery Nairobi'
  ]
});

const sections: LegalSection[] = [
  {
    id: 'overview',
    heading: 'Overview',
    body: (
      <>
        <p>
          This Delivery &amp; Refund Policy applies to orders placed through{' '}
          <Link href="/">www.ethasfishfarms.com</Link>, WhatsApp, phone or our farm and outlets. It explains how
          delivery works, how much delivery costs, and what to do if there is a problem with your order.
        </p>
        <p>
          Because our fish and fingerlings are fresh, living or perishable products, we handle problems through
          replacement or refund rather than change-of-mind returns. Nothing in this policy limits your rights
          under applicable Kenyan consumer law.
        </p>
      </>
    )
  },
  {
    id: 'delivery-areas-fees-pickup',
    heading: 'Delivery areas, fees and pickup',
    body: (
      <>
        <ul>
          <li>
            <strong>Kisumu County:</strong> standard same-day delivery is available across Kisumu County at{' '}
            <strong>KSh 200</strong>. This fee is shown at checkout before you pay.
          </li>
          <li>
            <strong>Other regions:</strong> for orders outside Kisumu County &mdash; including Nairobi, Kakamega,
            Vihiga, Siaya, Bungoma, Busia, Homa Bay, Migori, Kisii, wider Western Kenya and nationwide dispatch
            &mdash; message us on WhatsApp to arrange scheduled dispatch. The transport arrangement and delivery
            fee will be confirmed with you before dispatch. Fingerlings are transported with oxygenated
            transport.
          </li>
          <li>
            <strong>Pickup:</strong> pickup at our farm at Othany East, Seme Sub-County, Kisumu County is free.
            Contact us on WhatsApp before coming so we can prepare your order, and we will confirm when it is
            ready for collection during business hours.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'delivery-timing',
    heading: 'Delivery timing',
    body: (
      <>
        <ul>
          <li>
            Orders within Kisumu County are normally delivered the same day, subject to the time the order is
            confirmed, stock availability, weather and traffic.
          </li>
          <li>
            Deliveries outside Kisumu County are scheduled with you on WhatsApp. We will agree on the dispatch
            date and arrangement before your order leaves the farm.
          </li>
          <li>
            Delivery times are estimates. Weather, traffic, road conditions, availability of transport or other
            events outside our control can cause delays. We will contact you on WhatsApp or phone if there is a
            significant delay.
          </li>
          <li>
            If you are not available at the agreed delivery point or cannot be reached when the rider arrives,
            contact us as soon as possible so we can arrange another delivery time.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'receiving-your-order',
    heading: 'Receiving your order',
    body: (
      <>
        <ul>
          <li>Please be available to receive your order at the agreed place and time, and have your phone reachable.</li>
          <li>
            Check the items, quantities and condition of your order when it is handed over. If something is
            missing, wrong or visibly damaged, tell the rider or our team straight away and contact us.
          </li>
          <li>
            Fresh fish is perishable. Refrigerate or freeze it promptly, and keep it separate from ready-to-eat
            foods. Fingerlings should be acclimated and released following the guidance provided by our team.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'quality-issues-returns-refunds',
    heading: 'Quality issues, returns and refunds',
    body: (
      <>
        <p>
          <strong>Change of mind:</strong> because fresh fish is perishable, we do not accept returns or refunds
          for change of mind once an order has been delivered.
        </p>
        <p>
          <strong>24-hour quality complaint window:</strong> if your order is wrong, incomplete, damaged, spoiled
          or not as ordered, contact us within <strong>24 hours of delivery</strong>. Please have your order
          number (EF-XXXX-XXXX) ready and send:<br />
          a description of the problem, and photos where possible.
        </p>
        <p>
          We will review the complaint and, once verified, offer you a <strong>replacement or a refund</strong>{' '}
          for the affected item. We may ask you to keep the item or send more details so we can check what
          happened.
        </p>
        <p>
          <strong>Cancellations before dispatch:</strong> if you change your mind before your order is
          dispatched, contact us as soon as possible on WhatsApp. If dispatch has not yet started, we will cancel
          the order and refund any payment you have made. Once an order has been dispatched, cancellation may not
          be possible because of the perishable nature of our products.
        </p>
      </>
    )
  },
  {
    id: 'fingerlings-and-feeds',
    heading: 'Fingerlings and feeds',
    body: (
      <>
        <ul>
          <li>
            <strong>Fingerlings:</strong> if fingerlings arrive dead or visibly weak, contact us within{' '}
            <strong>24 hours of delivery</strong> with photos or a short video and the number affected. After we
            verify the issue, we will offer a replacement or refund for the affected fingerlings. Losses after
            stocking due to pond preparation, water quality, feeding, handling or management are not covered.
          </li>
          <li>
            <strong>Feeds:</strong> if you receive the wrong feed or a bag is damaged or torn on arrival, contact
            us within <strong>24 hours of delivery</strong> with photos of the bag and batch details. After we
            verify the issue, we will offer a replacement or refund for the affected feed.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'how-refunds-are-paid',
    heading: 'How refunds are paid',
    body: (
      <>
        <ul>
          <li>
            Approved refunds are paid via <strong>M-Pesa</strong> to the phone number used to pay for the order,
            unless we agree another method with you. If you paid cash in person, our team will agree with you how
            to send the M-Pesa refund.
          </li>
          <li>
            Refunds can only be sent once we have your correct M-Pesa number and any verification we need. M-Pesa
            processing times depend on the mobile money network; we will confirm on WhatsApp once the refund has
            been sent.
          </li>
          <li>
            If your order was cancelled by us because an item was unavailable, we will refund the affected amount
            in full.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'what-is-not-covered',
    heading: 'What is not covered',
    body: (
      <>
        <ul>
          <li>Change-of-mind returns after delivery of perishable products.</li>
          <li>Damage, spoilage or loss caused by improper storage, refrigeration or handling after delivery or pickup.</li>
          <li>Fingerling losses after stocking caused by pond preparation, water quality, feeding, handling or management.</li>
          <li>Claims about quality or missing items reported more than 24 hours after delivery.</li>
          <li>Delays caused by weather, traffic, road closures or other events outside our reasonable control &mdash; although we will still help you reschedule or track your order.</li>
        </ul>
      </>
    )
  },
  {
    id: 'how-to-contact-us',
    heading: 'How to contact us',
    body: (
      <>
        <p>To report a problem or request a cancellation, refund or replacement, contact us on:</p>
        <ul>
          <li>
            <strong>WhatsApp:</strong> <a href="https://wa.me/254712696427" target="_blank" rel="noopener noreferrer">+254 712 696427</a>
          </li>
          <li>
            <strong>Phone:</strong> <a href="tel:+254737548998">+254 737 548998</a> /{' '}
            <a href="tel:+254712696427">+254 712 696427</a>
          </li>
          <li>
            <strong>Email:</strong> <a href="mailto:info@ethasfarms.co.ke">info@ethasfarms.co.ke</a>
          </li>
        </ul>
        <p>
          Please include your order number (EF-XXXX-XXXX), what went wrong and photos where possible so we can
          help you faster. See also our <Link href="/terms-of-service">Terms of Service</Link> and{' '}
          <Link href="/privacy-policy">Privacy Policy</Link>.
        </p>
      </>
    )
  }
];

export default function DeliveryRefundPolicyPage() {
  return (
    <LegalPage
      title="Delivery & Refund Policy"
      intro="How delivery works at Ethasfish Farms, what it costs, and how we handle quality issues, replacements and refunds within 24 hours of delivery."
      path="/delivery-refund-policy"
      sections={sections}
    />
  );
}
