class PrivateNetworkAccessMiddleware:
    """Allow Chrome/Edge Private Network Access preflight requests in local/LAN dev."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.META.get("HTTP_ACCESS_CONTROL_REQUEST_PRIVATE_NETWORK") == "true":
            response["Access-Control-Allow-Private-Network"] = "true"
        return response

