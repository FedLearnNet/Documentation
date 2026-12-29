---
title: Federated Communication Layer
sidebar_position: 1
---

# Federated communication layer
This section is for contributors working on the federated communication layer of FL-Net. It lives in the [Federated-Learning-Communication-API](https://github.com/FedLearnNet/Federated-Learning-Communication-API) repository and consists of two Go services:

- **Controller:** one per federated learning node (participant and aggregator nodes, where the aggregator may either run on a Client or the Platform). It sends the data of a running federated Tool (e.g. model weights) via the Relay Server to other nodes and applies end-to-end encryption, SMPC, and DP. End to End encryption is not applies for broadcasts from the aggregator node for performance reasons.
- **Relay server:** one per network, deployed with the Platform. All controllers connect to it, and it relays messages between them.

Neither service orchestrates federated learning: the Learning APIs register and start runs. How the controller and relay server are used during a run is described step by step in the [Federated learning flow](../backend/federated-learning-flow.md).

## Getting started
The [README](https://github.com/FedLearnNet/Federated-Learning-Communication-API#readme) of the repository is the source of truth for the commands below. It also describes all configuration options and the internal architecture of both services.

**Prerequisites:** Go (version in `go.mod`), Docker for the images, and Python 3 for the end-to-end tests.

**Build and start** a relay server and a controller in development mode:
```bash
go build -o relay ./cmd/relay
go build -o controller ./cmd/controller

./relay --mode dev --tls-mode self-signed --domain localhost
./controller --address-tcp localhost:9141 --mode dev --tls-mode self-signed
```
Alternatively, `docker compose up` starts a relay and a controller from the published staging images.

**Testing:**
```bash
gofmt -l .                                   # must print nothing
go test ./...                                # unit tests
pip install -r e2etests/requirements.txt
bash e2etests/e2e_test.sh                    # end-to-end tests (plain, DP and SMPC message flows)
```
CI additionally runs golangci-lint and govulncheck.

## Ports

| Service | Port | Reached by | Purpose |
|---|---|---|---|
| Relay | `9140` (`RELAY_HTTP_PORT`, bound to `RELAY_HTTP_HOST`) | Global Learning API | Creates and stops FL-Net runs |
| Relay | `9141` (`RELAY_TCP_PORT`) | Clients' controllers (public) | FL-Net federated learning traffic |
| Relay | `9142` (`RELAY_FLOWER_PORT`) | Clients' controllers (public) | Flower Fleet API traffic of trainings with a Flower tool |
| Relay | `9143` (`RELAY_FLOWER_API_PORT`, bound to `RELAY_FLOWER_API_HOST`) | Global Learning API | Routes Flower runs to their SuperLink |
| Controller | `FL_RUN_MANAGER_PORT` (bound to `FL_RUN_MANAGER_HOST`; `8000` in the bundles) | Learning API | Orchestration of FL-Net runs |
| Controller | `APPCOMMV2_PORT` (`8001` in the bundles) | Tools | FL-Net messages of the tool's app |
| Controller | `8004` (`FLOWER_API_PORT`, bound to `FLOWER_API_HOST`) | Local Learning API | Opens and closes Flower runs |
| Controller | `8100`-`8199` (`FLOWER_PROXY_PORT_MIN`-`MAX`) | Tools | One TLS listener per open Flower run, for the tool's SuperNode |

The published port numbers of a deployment differ, e.g. the platform's relay ports are set by the FL-Net CLI. See
[Flower](../flower.md) for the Flower path.
