package pl.tankopis.app;

import android.app.Activity;

import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;

import java.util.Collections;

/**
 * Access tokens for Google Drive's hidden app folder, via Google Play services AuthorizationClient.
 * First call shows the account picker and consent; later calls return a fresh token silently.
 * Google recognizes the app by package name + signing SHA-1 (an "Android" OAuth client in Google Cloud Console),
 * so no client ID is needed here. Setup: docs/google-drive-sync.md
 */
@CapacitorPlugin(name = "TankopisGoogleAuth")
public class GoogleAuthPlugin extends Plugin {
    private static final String DRIVE_APPDATA = "https://www.googleapis.com/auth/drive.appdata";

    private ActivityResultLauncher<IntentSenderRequest> consent;
    private PluginCall pending;

    @Override
    public void load() {
        // Registered while the activity is being created, as the Activity Result API requires.
        consent = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::onConsent);
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", true));
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_APPDATA)))
            .build();
        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener(result -> {
                if (!result.hasResolution()) {
                    resolveToken(call, result);
                } else if (!interactive || result.getPendingIntent() == null) {
                    call.reject("Wymagane zalogowanie do Google", "CONSENT_REQUIRED");
                } else {
                    if (pending != null) pending.reject("Przerwano", "CANCELED");
                    pending = call;
                    consent.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
                }
            })
            .addOnFailureListener(e -> call.reject("Logowanie Google nie powiodło się: " + e.getMessage(), "AUTH_FAILED", e));
    }

    private void onConsent(ActivityResult r) {
        PluginCall call = pending;
        pending = null;
        if (call == null) return;
        if (r.getResultCode() != Activity.RESULT_OK || r.getData() == null) {
            call.reject("Anulowano logowanie Google", "CANCELED");
            return;
        }
        try {
            resolveToken(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(r.getData()));
        } catch (ApiException e) {
            call.reject("Logowanie Google nie powiodło się: " + e.getMessage(), "AUTH_FAILED", e);
        }
    }

    private void resolveToken(PluginCall call, AuthorizationResult result) {
        String token = result.getAccessToken();
        if (token == null) {
            call.reject("Google nie zwrócił tokenu dostępu", "AUTH_FAILED");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("accessToken", token);
        call.resolve(ret);
    }
}
