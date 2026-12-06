using UnityEngine;

public class MainMenuController : MonoBehaviour
{
    public GameObject mainTitlePanel, settingsPanel;

    void Start() { PlayerMovement.LockCursor(false); Time.timeScale = 1f; ShowMainTitleScreen(); }

    public void ShowMainTitleScreen() { if (mainTitlePanel != null) mainTitlePanel.SetActive(true); if (settingsPanel != null) settingsPanel.SetActive(false); }
    public void OpenSettingsMenu() { if (mainTitlePanel != null) mainTitlePanel.SetActive(false); if (settingsPanel != null) settingsPanel.SetActive(true); }

    public void StartNewGame()
    {
        if (GameManager.Instance != null) GameManager.Instance.ResetForNewGame();
        if (LevelSceneManager.Instance != null) LevelSceneManager.Instance.LoadMapForLevel(1);
    }

    public void ContinueGame()
    {
        int level = SaveSystem.Instance != null ? SaveSystem.Instance.LoadHighestLevel() : 1;
        if (GameManager.Instance != null) { GameManager.Instance.ResetForNewGame(); GameManager.Instance.currentLevel = level; }
        if (LevelSceneManager.Instance != null) LevelSceneManager.Instance.LoadMapForLevel(level);
    }

    public void QuitGame()
    {
#if UNITY_EDITOR
        UnityEditor.EditorApplication.isPlaying = false;
#else
        Application.Quit();
#endif
    }
}
