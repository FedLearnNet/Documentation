---
title: Understanding the network architecture
sidebar_position: 2
---

# Architecture overview

The **%%DEPLOYED_PRODUCT_NAME%% network** and **FL-Net software** follows a **federated star architecture**:

- A **Platform deployment** provides discovery, orchestration, and the interface for Data Scientists and Auditors.
- Multiple **Client deployments** are operated independently by individual data holders.

The key design choice: data holders don't have to give up local control just to join a shared network. A set of **disclosure control mechanisms** lives on the Client itself, ensuring that no non-anonymous personal data ever leaves the local environment.

## Main building blocks

### Platform

The Platform is the central, user-facing layer. It typically handles:

- Authentication of Clients, Data Scientists, and Auditors
- Schema creation and storage
- Secure data discovery across participating Clients
- Building, scanning, and storing Tools and Workflows, along with their audits
- Federated Learning (FL) project creation
- Handling FL project results, from viewing to publication

As the Platform is deployed as a multi service enseble, the following services are relevant for the network architecture:
- Global Learning API
- Data Modeler API
- Relay Server
- Orch API
- Reverse proxy (NGINX)

More information on the Platform's internal structure and its services can be found in the [Platform technical architecture](technical-architecture-platform.md).

### Clients

Clients are self-hosted nodes operated by Data Holders. They typically handle:

- Data ingestion, where connectors map local source data to global data standards (Schemas)
- Data administration and auditing of local data changes and protected federated access
- Disclosure control lets Data Holders define how their data may be discovered and securely used

As the Client is deployed as a multi service enseble, the following services are relevant for the network architecture:
- Local Learning API
- Controller
- Orch API
- Reverse proxy (NGINX)

For a general overview, see the [Client introduction](/docs/client-usage/welcome.md). For a detailed description of the Client's services, see the [Client technical architecture](technical-architecture-client.md), which also then links to the clients data flow.

For a hands-on look at what's configurable on the Client side, see the [Client usage docs](/docs/client-usage/welcome.md).

## Connection diagram

The following describes any connections going over the internet. Connections happening on the same host are ignored, except for a few Platform-internal hops showing where incoming traffic is routed. The DataHolder is assumed to be on another machine then their Client deployment.

```mermaid
flowchart LR
    subgraph Users["Users"]
        DataHolderA[Data Holder A]
        DataHolderB[Data Holder B]
        DataScientist[Data Scientist]
        Auditor[Auditor]
    end

    subgraph Clients["Client deployments"]
        subgraph ClientA["Client A"]
            LINK_A[NGINX reverse proxy]
            LLA_A[Local Learning API]
            CTRL_A[Controller]
            ORCH_A[Orch API]
        end
        ClientA[Client A]
        subgraph ClientB["Client B"]
            LINK_B[NGINX reverse proxy]
            LLA_B[Local Learning API]
            CTRL_B[Controller]
            ORCH_B[Orch API]
        end
    end

    subgraph Platform["Platform"]
         LINK_PLATFORM[NGINX reverse proxy]
         RELAY[Relay Server]
         GLA[Global Learning API]
         DMA[Data Modeler API]
         ORCH_PLATFORM[Orch API]
         Registry[Tool registry]
    end

    DataHolderA <-->|HTTPS via Browser 🔒 OAUTH-Auth protected | LINK_A
    DataHolderB <-->|HTTPS via Browser 🔒 OAUTH-Auth protected | LINK_B
    LLA_A <-->|HTTPS / WSS 🔒 OAUTH-Auth protected | LINK_PLATFORM
    LLA_B <-->|HTTPS / WSS 🔒 OAUTH-Auth protected | LINK_PLATFORM
    DataScientist <-->|HTTPS via Browser 🔒 OAUTH-Auth protected | LINK_PLATFORM
    Auditor <-->|HTTPS via Browser 🔒 OAUTH-Auth protected | LINK_PLATFORM
    LINK_PLATFORM -->|Relays requests| GLA
    LINK_PLATFORM -->|Relays requests| Registry
    GLA -->|Relays requests| DMA
    ORCH_PLATFORM -->|Pull Tool images| Registry
    CTRL_A -->|Federated learning communication channel during active FL 🔒 mTLS + application layer auth | RELAY
    CTRL_B -->|Federated learning communication channel during active FL 🔒 mTLS + application layer auth | RELAY
    CTRL_A -.->|Flower training traffic during an active FL with a Flower Tool 🔒 TLS | RELAY
    CTRL_B -.->|Flower training traffic during an active FL with a Flower Tool 🔒 TLS | RELAY

    classDef user fill:#eefaf1,stroke:#2e8b57,stroke-width:2px,color:#000
    classDef client fill:#e8f3ff,stroke:#3a7bd5,stroke-width:2px,color:#000
    classDef platform fill:#fff4e5,stroke:#d98b2b,stroke-width:2px,color:#000

    class DataHolderA,DataHolderB,DataScientist,Auditor user
    class ClientA,ClientB client
    class PlatformNode platform
```

### Client connections

#### Incoming

**Data Holder access:** `Data Holder(browser) —[HTTPS]→ Client (NGINX reverse proxy)`

The Client exposes one HTTP entry point for the Data Holder. How it's secured ultimately depends on how the local IT admin deployed the Client, but the FL-Nets deployment scripts and docs support the following options:

- **HTTPS with a CA-issued certificate supplied to the Client** (recommended). The IT admin supplies the certificate; the Client terminates TLS via NGINX. By default this:
  - Allows **TLS 1.2 and 1.3 only**
  - Enables **HSTS**, with a 1-year max-age and `includeSubDomains`
- **HTTPS with a self-signed certificate supplied to the Client.** A script for generating the self-signed certificate is provided. Unlike the CA-signed option, **HSTS should not be enabled** here — modern browsers will otherwise refuse the connection.

Alternatively, Clients can put their **own reverse proxy** in front, or connect via an **SSH tunnel**. See the [Client deployment docs](../../deployment/client/deploy-client.md) for details.

#### Outgoing (Client → Platform)

1. **Federated secured access:** `Client (Local Learning API) ⟷[HTTPS]⟷ Platform (NGINX reverse proxy)`
   An outgoing connection from the Client to the Platform is established over **HTTPS (port 443)**, including a **WebSocket (WSS)** connection. This connection also includes the pulling of Tools via the Platform deployed Tool registry (same domain and port).
   On the %%DEPLOYED_PRODUCT_NAME%% network, this uses the default FL-Net Platform settings: a Let's Encrypt certificate supplied to the Platform, with TLS terminated via NGINX, which:
   - Allows **TLS 1.2 and 1.3 only**
   - Enables **HSTS**, with a 1-year max-age and `includeSubDomains`

2. **Federated learning communication:** `Client (Controller) ⟷[TCP]⟷ Platform (Relay Server) ⟷[TCP]⟷ Client/Platform (Controller)`
   To relay messages during an active federated learning run, the Client and Platform open a **TCP connection (port %%DEPLOYED_PRODUCT_TCP_PORT%%)** secured with **mTLS 1.3**.

   On top of that, every message sent from a Client is individually encrypted ECIES-style over X25519. The shared secret is derived via ECDH, combining the recipient's per-run ephemeral public key with a per-message ephemeral private key generated by the sender. This extra layer does **not** apply to the initial handshake, the per-run ephemeral public key exchange, or aggregated models sent by the aggregator (deployed on either the Platform or a Client, as specified in the FL request).

3. **Federated learning with a Flower Tool:** `Client (Controller) ⟷[HTTPS]⟷ Platform (Relay Server) ⟷[HTTPS]⟷ Platform (Flower aggregator)`
   Tools built on the [Flower](https://flower.ai) framework communicate with Flower's own protocol instead of the federated communication channel above. Their traffic still leaves the Client only through the Controller: the Tool connects to its Controller, which passes Flower's requests to a **separate port of the Relay Server (port %%DEPLOYED_PRODUCT_FLOWER_PORT%%)** over **HTTPS** (TLS checked against the Relay Server's public certificate). The Relay Server passes them on to that run's Flower aggregator, which always runs on the Platform. Only Flower's client API passes; requests for a run the Relay Server does not know are refused.

   The **message encryption described in point 2 does not apply** to Flower traffic: it is protected by TLS on each hop, so the Controller and the Relay Server could technically observe it. %%DEPLOYED_PRODUCT_NAME%%'s secure multi-party computation (SMPC) and differential privacy do not apply either; whatever protection a Flower Tool offers is part of the Tool itself. Flower additionally authenticates each Client's Flower node with a key registered for the run. See the [Flower contribution guide](../../contribution-guide/flower.md) for the details.

Bug reports need no connection from the Client: *Report an issue* opens a prefilled issue on [GitHub](https://github.com/FedLearnNet/.github/issues/new) in the Data Holder's Browser, which they review and submit with their own GitHub account.

---

#### Potential connections

Tools run as part of a federated learning run are especially sensitive, since they access non-anonymous, personal data.

At the connection level, most Tools are restricted to the dedicated Federated Learning Communication channel only. Any Tool that requests broader access — for example, to the host machine (a database loader) or to the internet (a model download) — is flagged and **always** requires manual approval.

Please refer to the [security model](security-model.md) and [data flow client](data-flow-client.md) for details on how Tools are vetted and approved, and how their access is restricted.

#### Intra Client connections
Please refer to the [Client technical architecture](technical-architecture-client.md) for details on how the Client's internal services communicate with each other.

### Platform connections

These connections are in addition to the ones described above under [Client connections](#client-connections). Data Scientist and Auditor access uses the same HTTPS settings described there. The Platform exposes one HTTP entry point shared by Data Scientists, Auditors, and Clients.

#### Incoming
Apart from the outgoing connections listed under [Client connections](#client-connections), the Data Scientist and Auditor connect to the Platform over HTTPS (port 443). The Platform terminates TLS via NGINX, which:
- Allows **TLS 1.2 and 1.3 only**
- Enables **HSTS**, with a 1-year max-age and `includeSubDomains`

#### Outgoing

1. **[UMLS](https://www.nlm.nih.gov/research/umls/index.html) access:** `Platform (Global Learning API) ⟷[HTTPS]⟷ UMLS`
   The Platform may connect to the UMLS API to retrieve UMLS concepts and their relations.

2. **Semantic Scholar / PubMed access:** `Platform (Global Learning API) ⟷[HTTPS]⟷ Semantic Scholar / PubMed`
   The Platform may connect to the Semantic Scholar and PubMed APIs as part of its research assistance features. These requests contain only text from the Data Scientist. The exact accessed domains are https://api.semanticscholar.org/ and https://eutils.ncbi.nlm.nih.gov/

3. **LLM server (UHAM) access:** `Platform (Global Learning API) ⟷[HTTPS]⟷ LLM server`
   The Platform may connect to the LLM server run by [Cosy Bio](https://cosy.bio) for the chatbot feature. These requests contain only data provided by the Data Scientist and the public Tool-Store. Alternatively if the default LLM server address is changed, whichever configured LLM server is used.

4. **Docker hub/chainguard** access: `Platform (Global Learning API) ⟷[HTTPS]⟷ Docker hub / Chainguard`
   Tools are packaged docker images built on the Platform. The Platform must therefore pull the base images for Tools which may be stored in the Docker hub registry or the Chainguard registry. These requests contain no Client data.

*Running a self-hosted FL-Net Platform? Contact your Platform administrator, since these defaults may have been changed. See the [Platform deployment docs](../../deployment/self-deployment-guide.md) for more.*

#### Intra Platform connections

The Platform uses an ensemble of docker containers to run its services. These containers communicate with each other via the Docker network, which is isolated from the host network. The Platforms's internal services communicate over plain HTTP, with a deployed NGINX reverse proxy as part of the Platform handling TLS termination and routing incoming traffic from the Client, a Data Scientist or an Auditor to the appropriate service. The Platforms's internal services are not exposed to the host network, and only the NGINX reverse proxy and the Relay Server used for the Federated learning communication are exposed to the host network/the internet. The Relay Server exposes two ports: port %%DEPLOYED_PRODUCT_TCP_PORT%% for the federated communication channel and port %%DEPLOYED_PRODUCT_FLOWER_PORT%% for trainings with a Flower Tool.

## During deployment

During deployment, the Platform and Client must be able to pull the docker image ensemble that represents a Platform/Client.
An outgoing connection will be established to
- the FL-Net github organization package registry (ghcr.io/fedlearnnet/) to pull the Platform/Client images
- the chainguard docker registry (https://registry.chainguard.dev) to pull the nginx base image
- the docker hub registry to pull e.g. the database images.

After deployment, each Client's Orch API pulls Tool images from the Platform's Tool registry when ETL or federated-learning workflows execute. The registry is reached via the Platform domain, which the Client must be able to reach anyway. This runtime image pull is separate from pulling the Client's own deployment images.

## Further reading

We recommend diving into whichever side is more relevant to you:

**Client**
The [Client technical architecture](technical-architecture-client.md) covers its internal structure — components, how they interact, and how it's deployed — and links on to the [Client data flow](data-flow-client.md), which details what data flows in and out. Read the technical architecture first; it provides context the data flow page assumes.

**Platform**
The [Platform technical architecture](technical-architecture-platform.md) covers its internal structure — components, how they interact, and how it's deployed.
