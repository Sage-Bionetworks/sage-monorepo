FROM ghcr.io/sage-bionetworks/agora-api-next-base:local

# Read by the health checker that sage.container-health-check adds to the base image. Liveness
# leaves out the MongoDB health indicator, so a short database outage doesn't get healthy
# containers replaced. Keep THC_PORT in sync with server.port.
ENV THC_PORT=3334 \
    THC_PATH=/actuator/health/liveness

HEALTHCHECK --interval=15s --timeout=5s --retries=3 --start-period=90s --start-interval=2s \
  CMD ["/workspace/health-check"]
