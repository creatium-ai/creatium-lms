<#-- Keycloak's own line, except that it starts ticked on the page for a new password. On its other
pages, such as setting up a one-time code, it starts empty as before. -->
<#import "field.ftl" as field>
<#macro logoutOtherSessions>
    <div id="kc-form-options" class="${properties.kcFormOptionsClass!}">
        <div class="${properties.kcFormOptionsWrapperClass!}">
            <@field.checkbox name="logout-sessions" label=msg("logoutOtherSessions") value=(pageId!"") == "login-update-password" />
        </div>
    </div>
</#macro>
