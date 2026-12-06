using UnityEngine;

public class PauseMenuController : MonoBehaviour
{
    public static PauseMenuController Instance { get; private set; }

    public GameObject pausePanel;
    public bool IsPaused { get; private set; }

    void Awake() { Instance = this; }
    void OnDestroy() { if (Instance == this) Instance = null; Time.timeScale = 1f; }
    void Start() { if (pausePanel != null) pausePanel.SetActive(false); }

    void Update()
    {
        if (GameInput.PauseDown && (GameManager.Instance == null || !GameManager.Instance.isGameOver)) TogglePause();
    }

    public void TogglePause() { if (IsPaused) ResumeGame(); else PauseGame(); }

    public void PauseGame()
    {
        IsPaused = true; Time.timeScale = 0f; AudioListener.pause = true;
        if (pausePanel != null) pausePanel.SetActive(true);
        PlayerMovement.LockCursor(false);
    }

    public void ResumeGame()
    {
        IsPaused = false; Time.timeScale = 1f; AudioListener.pause = false;
        if (pausePanel != null) pausePanel.SetActive(false);
        PlayerMovement.LockCursor(true);
    }

    public void QuitToMainMenu()
    {
        IsPaused = false; Time.timeScale = 1f; AudioListener.pause = false;
        if (LevelSceneManager.Instance != null) LevelSceneManager.Instance.LoadMainMenu();
    }
}
