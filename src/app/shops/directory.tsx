import Link from "next/link";
import ProviderPhoto from "./provider-photo";

import type { Directory as DirectoryData } from "../../lib/directory/queries";

export default function Directory({ data }: { data: DirectoryData }) {
  const { services, providers, selectedService, invalidService, count } = data;
  return <>
    <section className="directory-hero" aria-labelledby="directory-title">
      <h1 id="directory-title">Find bike repair in Ithaca</h1>
      <p>Browse local shops and programs that can work on your bike.</p>
      {invalidService && <p className="directory-notice">That repair filter is no longer available. Showing all providers.</p>}
      {selectedService?.guideUrl && <p className="directory-notice">Showing providers for {selectedService.label}. <Link href={selectedService.guideUrl}>View repair guide</Link></p>}
    </section>
    <div className="directory-content">
      <form action="/shops" method="get" className="directory-filter">
        <fieldset>
          <legend>Filter by repair</legend>
          <div className="directory-options">
            {[{ key: "", label: "All providers" }, ...services].map((service) => <label className="directory-option" key={service.key}>
              <input type="radio" name="service" value={service.key} defaultChecked={(selectedService?.key || "") === service.key} />
              <span>{service.label}</span>
            </label>)}
          </div>
        </fieldset>
        <button className="directory-action directory-apply" type="submit">Apply filter</button>
      </form>
      <section className="directory-results" aria-labelledby="directory-results-title">
        <div className="directory-results-heading"><h2 id="directory-results-title">{selectedService?.label || "All providers"}</h2><p>{count} {count === 1 ? "provider" : "providers"}</p></div>
        {count === 0 ? <div className="directory-empty">
          <h3>{selectedService ? "No matching providers" : "No providers listed yet"}</h3>
          <p>{selectedService ? "Browse all providers and contact one to ask about this repair." : "Check back later or browse the repair guides."}</p>
          <Link className="directory-action" href={selectedService ? "/shops" : "/guides"}>{selectedService ? "View all providers" : "Browse repair guides"}</Link>
        </div> : <ul className="directory-cards">{providers.map((provider) => {
          const address = `${provider.streetAddress}, ${provider.city}, ${provider.state} ${provider.zip}`;
          const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
          return <li className="directory-provider" key={provider.id}><article className="directory-card">
            <ProviderPhoto src={provider.photoUrl} alt={provider.photoAlt} />
            <div className="directory-card-heading"><h3>{provider.name}</h3><p className="directory-address">{address}</p><p className="directory-type">{provider.kind === "bike_shop" ? "Bike shop" : "Fixed-location program"}</p></div>
            <div className="directory-card-details">
              {provider.services.length ? <ul className="directory-tags" aria-label="Available repairs">{provider.services.map((service) => <li className={service.key === selectedService?.key ? "match" : undefined} key={service.key}>{service.label}</li>)}</ul> : <p className="directory-note">Repairs haven’t been listed yet.</p>}
              {provider.visitNotes && <p className="directory-note">{provider.visitNotes}</p>}
              {(provider.phone || provider.website) && <p className="directory-contact">{provider.phone && <a href={`tel:${provider.phone}`}>{provider.phone}</a>}{provider.phone && provider.website && " · "}{provider.website && <a href={provider.website}>Website</a>}</p>}
              <a className="directory-action" href={directions} aria-label={`Get directions to ${provider.name}`}>Get directions <span aria-hidden="true">↗</span></a>
            </div>
          </article></li>;
        })}</ul>}
      </section>
    </div>
  </>;
}
